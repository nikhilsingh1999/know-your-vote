
import fs from "node:fs";
import path from "node:path";

export async function downloadCertificate(client, participantName) {
    const directory = path.resolve("certificates");

    fs.mkdirSync(directory, { recursive: true });

    // Fetch participant home page
    const homeResponse = await client.get("/home", {
        headers: {
            Accept: "text/html"
        }
    });

    const html =
        typeof homeResponse.data === "string"
            ? homeResponse.data
            : String(homeResponse.data);

    // Extract certificate ID from HTML
    const match = html.match(
        /\/api\/certificates\/([A-Za-z0-9_-]+)/ 
    );

    if (!match) {
        throw new Error(
            "Certificate ID not found in participant home page."
        );
    }

    const certificateId = match[1];

    console.log("Certificate ID:", certificateId);

    // Download certificate
    const response = await client.get(
        `/api/certificates/${certificateId}`,
        {
            responseType: "arraybuffer"
        }
    );

    const contentType = response.headers["content-type"] || "";

    if (!contentType.includes("pdf")) {
        throw new Error("Certificate response is not a PDF.");
    }

    const safeName = participantName;

    const filePath = path.join(
        directory,
        `${safeName}_certificate.pdf`
    );

    fs.writeFileSync(filePath, response.data);

    console.log("Certificate downloaded:", filePath);

    return filePath;
}
