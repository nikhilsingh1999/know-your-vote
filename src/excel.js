
import * as XLSX from "xlsx";
import fs from "node:fs";

export function loadParticipants(filePath) {
    const fileBuffer = fs.readFileSync(filePath);

    const workbook = XLSX.read(fileBuffer, {
        type: "buffer"
    });

    const sheet =
        workbook.Sheets["Names and Mobile Numbers"] ||
        workbook.Sheets[workbook.SheetNames[0]];

    if (!sheet) {
        throw new Error("Excel worksheet not found.");
    }

    const rows = XLSX.utils.sheet_to_json(sheet, {
        defval: "",
        raw: false
    });

    return rows
        .map((row, index) => ({
            id: index + 1,
            name: String(
                row["Name (as extracted)"] || ""
            ).trim(),
            mobile: String(
                row["Mobile Number"] || ""
            ).replace(/\.0$/, "").replace(/\s/g, "").trim()
        }))
        .filter(person => person.name && person.mobile);
}
