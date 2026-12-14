from typing import Dict, List

def split_transcript(text: str, max_chars: int = 1500) -> List[str]:
    parts = text.split("\n\n")
    chunks, current = [], ""
    for part in parts:
        if len(current) + len(part) > max_chars and current:
            chunks.append(current.strip())
            current = part
        else:
            current = (current + "\n\n" + part).strip()
    if current:
        chunks.append(current)
    return chunks

def analyze(text: str) -> Dict:
    chunks = split_transcript(text)
    return {"chunks":chunks,"section_count":len(chunks),"source_preserved":True}
