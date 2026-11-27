function words(text) {
    return text.toLocaleLowerCase('id-ID').match(/[\p{L}\p{N}]+/gu) || [];
}

export function resemblesAssistantSpeech(transcript, speech) {
    const heard = words(transcript);
    const spoken = words(speech);
    if (!heard.length || !spoken.length) return false;
    // A contiguous phrase or a close transcription of the assistant's words
    // can be the speaker feeding back into the microphone.
    const similar = (a, b) => {
        if (a === b) return true;
        if (Math.min(a.length, b.length) < 4) return false;
        if (Math.abs(a.length - b.length) > 1) return false;
        let i = 0, j = 0, edits = 0;
        while (i < a.length && j < b.length) {
            if (a[i] === b[j]) { i++; j++; continue; }
            if (++edits > 1) return false;
            if (a.length > b.length) i++;
            else if (b.length > a.length) j++;
            else { i++; j++; }
        }
        return edits + (a.length - i) + (b.length - j) <= 1;
    };
    for (let start = 0; start <= spoken.length - heard.length; start++) {
        if (heard.every((word, i) => similar(word, spoken[start + i]))) return true;
    }
    return false;
}
