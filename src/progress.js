
import fs from "node:fs";
import path from "node:path";

const PROGRESS_FILE = path.resolve("progress.json");

export function loadProgress() {
    if (!fs.existsSync(PROGRESS_FILE)) {
        return {
            nextIndex: 0,
            completed: [],
            skipped: []
        };
    }

    return JSON.parse(
        fs.readFileSync(PROGRESS_FILE, "utf8")
    );
}

export function saveProgress(progress) {
    fs.writeFileSync(
        PROGRESS_FILE,
        JSON.stringify(progress, null, 2)
    );
}
