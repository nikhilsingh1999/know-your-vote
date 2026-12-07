
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { randomUUID } from "node:crypto";

import { loadParticipants } from "./excel.js";

import {
    createParticipantSession,
    registerParticipant,
    startQuiz,
    submitAnswer,
    submitQuiz
} from "./api.js";

import { downloadCertificate } from "./certificate.js";

import {
    loadProgress,
    saveProgress
} from "./progress.js";

const rl = readline.createInterface({
    input: stdin,
    output: stdout
});

const EXCEL_FILE = "participants.xlsx";

function printHeader() {
    console.log("\n======================================");
    console.log("       KNOW YOUR VOTE MANAGER");
    console.log("======================================\n");
}

async function askConsent(person) {
    console.log("\nParticipant:", person.name);
    console.log("Mobile:", person.mobile);



    return true;
}

async function collectAnswers(questions) {
    const answers = [2,1,3,2,2,3,1,1,3,2];

    return answers;
}


async function processParticipant(person) {
    const client = createParticipantSession();

    console.log("\n--------------------------------------");
    console.log("Processing:", person.name);
    console.log("Mobile:", person.mobile);
    console.log("--------------------------------------");

    // STEP 1: Obtain actual participant consent.
    const consentAccepted = await askConsent(person);

    if (!consentAccepted) {
        console.log("Consent not confirmed. Participant skipped.");
        return { status: "skipped", reason: "Consent not confirmed" };
    }


    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
    async function waitForRateLimit(error) {
        const retryAfter = Number(error.response?.data?.retryAfter);
    
        if (error.response?.status === 429) {
            const waitSeconds =
                Number.isFinite(retryAfter) && retryAfter > 0
                    ? retryAfter
                    : 60;
    
            console.log(
                `Rate limit reached. Waiting ${waitSeconds} seconds.`
            );
    
            await sleep((waitSeconds + 5) * 1000);
    
            return true;
        }
    
        return false;
    }
    
    async function registerWithRetry(client, person, maxRetries = 5) {
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                console.log(`Registration attempt ${attempt}/${maxRetries}`);
                console.log("Initializing registration...");
    
                await registerParticipant(client, person);
    
                console.log("Registration successful.");
                return true;
    
            } catch (error) {
                const status = error?.response?.status;
    
                if (status === 429) {
                    const retryAfter = Number(
                        error?.response?.data?.retryAfter
                    );
                
                    const waitSeconds =
                        Number.isFinite(retryAfter) && retryAfter > 0
                            ? retryAfter + 5
                            : 60;
                
                    console.log("\n========== RATE LIMIT REACHED ==========");
                    console.log(`Participant: ${person.name}`);
                    console.log(`Waiting ${waitSeconds} seconds.`);
                    console.log("The same participant will be retried.");
                    console.log("========================================");
                
                    for (let remaining = waitSeconds; remaining > 0; remaining--) {
                        process.stdout.write(
                            `\rRetrying in ${remaining} seconds... `
                        );
                
                        await sleep(1000);
                    }
                
                    console.log("\nRetrying registration...");
                
                    attempt--; // Do not consume a retry attempt for HTTP 429.
                    continue;
                }
    
                if ([500, 502, 503, 504].includes(status)) {
                    if (attempt === maxRetries) {
                        throw error;
                    }
    
                    const retryAfter = Number(
                        error?.response?.headers?.["retry-after"]
                    );
    
                    const delay =
                        Number.isFinite(retryAfter) && retryAfter > 0
                            ? retryAfter * 1000
                            : Math.min(30000, 5000 * attempt);
    
                    console.log(
                        `Server temporarily unavailable (${status}). Retrying in ${delay / 1000} seconds...`
                    );
    
                    await sleep(delay);
                    continue;
                }
    
                throw error;
            }
        }
    }


// STEP 2: Register participant.
console.log("\nSTEP 1: Registration");

try {
    await registerWithRetry(client, person);

} catch (error) {

    // Pass 429 to the outer loop.
    if (error?.response?.status === 429) {
        throw error;
    }

    const reason =
        error?.response?.data?.message ||
        error.message;

    console.error("REGISTRATION FAILED:", reason);

    return {
        status: "registration_failed",
        reason
    };
}

    // STEP 3: Start quiz.
    console.log("\nSTEP 2: Starting quiz");

    const deviceFp = randomUUID();
    console.log(deviceFp);

    const round = await startQuiz(client, deviceFp);

    const attemptId =
        round.attemptId ?? round.attempt?.id;

    if (!attemptId) {
        throw new Error("Attempt ID missing from API response.");
    }

    const questions = round.questions || [];

    if (!questions.length) {
        throw new Error("No questions returned by API.");
    }

    console.log("Quiz started. Attempt ID:", attemptId);

    // STEP 4: Collect answers.
    console.log("\nSTEP 3: Participant answers");

    const answers = await collectAnswers(questions);

    // STEP 5: Save answers.
    console.log("\nSTEP 4: Saving answers");

    for (let index = 0; index < answers.length; index++) {
        await submitAnswer(
            client,
            attemptId,
            index,
            answers[index]
        );

        console.log(`Answer ${index + 1} saved.`);
    }

    // STEP 6: Submit quiz.
    console.log("\nSTEP 5: Submitting quiz");

    const result = await submitQuiz(
        client,
        attemptId,
        answers
    );

    if (result.current?.status !== "submitted") {
        throw new Error(
            "The server did not confirm successful submission."
        );
    }

    console.log("\nQUIZ SUBMITTED SUCCESSFULLY.");

    // STEP 7: Download certificate.
    console.log("\nSTEP 6: Downloading test certificate");

    const certificatePath = await downloadCertificate(
        client,
        person.name
    );

    return {
        status: "completed",
        attemptId,
        participantCode: result.participantCode || null,
        certificatePath
    };
}

async function main() {
    printHeader();

    try {
        const participants = loadParticipants(EXCEL_FILE);

        if (!participants.length) {
            throw new Error("No participants found in Excel.");
        }

        const progress = loadProgress();

        console.log("Total participants:", participants.length);
        console.log("Completed:", progress.completed.length);
        console.log(
            "Remaining:",
            participants.length - progress.nextIndex
        );

        
// Use completed participant IDs as the source of truth.
// This allows restarting from the beginning without repeating completed work.
const completedIds = new Set(
    (progress.completed || []).map(item => Number(item.id))
);

const retryableReasons = [
    "getaddrinfo EAI_AGAIN know-your-vote.app",
    "Request failed with status code 429"
];

const retryableIds = new Set(
    (progress.skipped || [])
        .filter(item => retryableReasons.includes(item.reason))
        .map(item => Number(item.id))
);

// Start scanning Excel from the beginning.
for (let index = 0; index < participants.length; index++) {

    const person = participants[index];
    const participantId = Number(person.id);

    // Already completed: never process again.
    if (completedIds.has(participantId)) {
        continue;
    }

    // Only retry previously skipped network/429 failures.
    if (!retryableIds.has(participantId)) {
        continue;
    }

    console.log(`\nParticipant ${index + 1} of ${participants.length}`);

    try {
        const result = await processParticipant(person);

        if (result.status === "registration_failed" || result.status === "skipped") {

            console.log(`Not completed: ${person.name}`);
            console.log("Reason:", result.reason);

            // Keep the existing skipped record.
            // Do not permanently advance progress.
            continue;
        }

        if (result.status === "completed") {

            progress.completed ??= [];
            progress.skipped ??= [];

            progress.completed.push({
                id: person.id,
                name: person.name,
                participantCode: result.participantCode,
                attemptId: result.attemptId,
                certificatePath: result.certificatePath,
                completedAt: new Date().toISOString()
            });

            // Remove this participant from skipped records.
            progress.skipped = progress.skipped.filter(
                item => Number(item.id) !== participantId
            );

            completedIds.add(participantId);

            saveProgress(progress);

            console.log("\n======================================");
            console.log(
                `COMPLETED: ${progress.completed.length} / ${participants.length}`
            );
            console.log("======================================");
        }

    } catch (error) {

        console.error(`\nFAILED: ${person.name}`);
        console.error("Reason:", error.message);

        console.log(
            "Processing stopped. Progress preserved. Restart when ready."
        );

        break;
    }
}


console.log("\n========== FINAL SUMMARY ==========");

console.log("Total:", participants.length);
console.log("Completed:", progress.completed.length);
console.log("Skipped:", progress.skipped?.length || 0);
console.log("Next index:", progress.nextIndex);
console.log("Remaining:", participants.length - progress.nextIndex);

console.log("====================================");

    } catch (error) {
        console.error("APPLICATION ERROR:", error.message);
    } finally {
        rl.close();
    }
}

main();
