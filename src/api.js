
import axios from "axios";
import { CookieJar } from "tough-cookie";
import { wrapper } from "axios-cookiejar-support";

export const BASE_URL = "https://know-your-vote.app";

export function createParticipantSession() {
    const jar = new CookieJar();

    const client = wrapper(
        axios.create({
            baseURL: BASE_URL,
            jar,
            withCredentials: true,
            timeout: 30000,
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            }
        })
    );

    return client;
}

export async function apiRequest(client, endpoint, payload) {
    const response = await client.post(endpoint, payload);

    const data = response.data;

    console.log(`API: ${endpoint}`);
    console.log("Response:", data);

    if (data?.ok === false) {
        throw new Error(
            data.message || `API failed: ${endpoint}`
        );
    }

    return data;
}

export async function registerParticipant(client, person) {
    console.log("\nInitializing registration...");

    const start = await apiRequest(
        client,
        "/api/auth/register-start",
        {
            mobile: person.mobile
        }
    );

    console.log("Registration initialized:", start);

    const registration = await apiRequest(
        client,
        "/api/register",
        {
            name: person.name,
            classOrCourse: "",
            language: "en",
            declarationAccepted: true,
            consentAccepted: true,
            districtId: 461,
            email: "",
            institutionName: ""
        }
    );

    console.log("Registration completed:", registration);

    return registration;
}

export async function startQuiz(client) {
    return apiRequest(
        client,
        "/api/round/start",
        {
            round: 1,
            deviceFp: crypto.randomUUID()
        }
    );
}

export async function submitAnswer(
    client,
    attemptId,
    index,
    position
) {
    return apiRequest(
        client,
        "/api/round/answer",
        {
            attemptId,
            index,
            position
        }
    );
}

export async function submitQuiz(
    client,
    attemptId,
    answers
) {
    return apiRequest(
        client,
        "/api/round/submit",
        {
            attemptId,
            answers
        }
    );
}
