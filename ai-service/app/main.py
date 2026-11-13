from __future__ import annotations

import importlib.util
import io
import os
import re
import shutil
from typing import Optional

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from pypdf import PdfReader
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))

from app.semantic import MODEL_NAME, model_state, semantic_similarity

app = FastAPI(title="HireLens AI Service", version="1.1.0", description="Privacy-conscious resume parsing and job analysis")
cors_origins = [origin.strip() for origin in os.getenv("CORS_ORIGINS", os.getenv("CLIENT_URL", "http://localhost:5173")).split(",") if origin.strip()]
app.add_middleware(CORSMiddleware, allow_origins=cors_origins, allow_credentials=False, allow_methods=["GET"], allow_headers=["*"])

class Experience(BaseModel):
    role: Optional[str] = None
    company: Optional[str] = None
    duration: Optional[str] = None
    description: Optional[str] = None

class Education(BaseModel):
    institution: Optional[str] = None
    degree: Optional[str] = None
    field: Optional[str] = None
    year: Optional[str] = None

class Profile(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    skills: list[str] = Field(default_factory=list)
    education: list[Education] = Field(default_factory=list)
    experience: list[Experience] = Field(default_factory=list)
    projects: list[str] = Field(default_factory=list)
    certifications: list[str] = Field(default_factory=list)
    achievements: list[str] = Field(default_factory=list)

class ParsedResume(BaseModel):
    profile: Profile
    extractedText: str
    warnings: list[str] = Field(default_factory=list)

class JobDescription(BaseModel):
    description: str = Field(min_length=10, max_length=30000)

class MatchRequest(BaseModel):
    job: dict
    candidateEvidence: dict

_DATE = re.compile(r"(?i)(?:\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}\b|\b\d{1,2}/\d{4}\b|\b(?:19|20)\d{2}\s*(?:-|–|—|to|through)\s*(?:(?:19|20)\d{2}|present|current)\b|\b(?:19|20)\d{2}\s*[-–—]\s*(?:present|current)\b)")
_HEADINGS = {
    "experience": re.compile(r"^(?:(?:work|professional)\s+)?experience|employment\s+history|professional\s+history$", re.I),
    "education": re.compile(r"^(?:education|academic\s+background)$", re.I),
    "projects": re.compile(r"^(?:selected\s+)?projects?$", re.I),
    "certifications": re.compile(r"^(?:certifications?|licenses?)$", re.I),
    "achievements": re.compile(r"^(?:achievements?|awards?|honors?)$", re.I),
    "skills": re.compile(r"^(?:technical\s+)?skills$", re.I),
}

def _clean_lines(text: str) -> list[str]:
    return [re.sub(r"\s+", " ", line).strip() for line in text.splitlines() if line.strip()]

def _sections(lines: list[str]) -> dict[str, list[str]]:
    result: dict[str, list[str]] = {k: [] for k in _HEADINGS}
    current: str | None = None
    for line in lines:
        heading = next((name for name, pattern in _HEADINGS.items() if pattern.fullmatch(line.rstrip(":"))), None)
        if heading:
            current = heading
            continue
        if current:
            result[current].append(line)
    return result

def _experience(lines: list[str]) -> list[Experience]:
    found: list[Experience] = []
    current: dict | None = None
    pending: list[str] = []
    for line in lines:
        date = _DATE.search(line)
        if date:
            before = line[:date.start()].strip(" |,–—-")
            after = line[date.end():].strip(" |,–—-")
            title_from_pending = None
            if not before:
                for index in range(len(pending) - 1, -1, -1):
                    candidate = pending[index].lstrip("-*• ").strip()
                    if not pending[index].lstrip().startswith(("-", "•", "*")) and len(candidate) < 100 and len(candidate.split()) <= 14:
                        title_from_pending = pending.pop(index)
                        break
            if current:
                current["description"] = " ".join(x.lstrip("-*• ").strip() for x in pending).strip() or None
                found.append(Experience(**current))
            title_line = before or (title_from_pending.lstrip("-*• ").strip() if title_from_pending else "")
            role, company = title_line or None, None
            parts = re.split(r"\s+(?:\||@|at)\s+", title_line, maxsplit=1, flags=re.I)
            if len(parts) == 2:
                role, company = parts[0].strip() or None, parts[1].strip() or None
            current = {"role": role, "company": company, "duration": date.group(0), "description": None}
            pending = [after] if after else []
        elif current:
            pending.append(line)
        else:
            pending.append(line)
    if current:
        current["description"] = " ".join(x.lstrip("-*• ").strip() for x in pending).strip() or None
        found.append(Experience(**current))
    return [entry for entry in found if entry.role or entry.company or entry.description]

def extract_profile(text: str) -> Profile:
    lines = _clean_lines(text)
    email = re.search(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", text, re.I)
    phone = re.search(r"(?<!\w)(?:\+?\d[\d\s().-]{7,}\d)(?!\w)", text)
    name = next((line for line in lines[:8] if len(line) < 70 and len(line.split()) <= 5 and not re.search(r"@|resume|curriculum|phone|linkedin|https?://|\d{3}", line, re.I)), None)
    skills_vocab = ["python", "typescript", "javascript", "react", "node.js", "express", "mongodb", "postgresql", "sql", "aws", "docker", "kubernetes", "redis", "java", "c++", "machine learning", "natural language processing", "fastapi", "git", "azure", "gcp", "html", "css", "pytorch", "tensorflow"]
    skills = [skill for skill in skills_vocab if re.search(r"(?<!\w)" + re.escape(skill) + r"(?!\w)", text, re.I)]
    sections = _sections(lines)
    education: list[Education] = []
    for line in sections["education"]:
        year = re.search(r"\b(?:19|20)\d{2}\b", line)
        degree = re.search(r"(?i)\b(B\.?S\.?|B\.?A\.?|M\.?S\.?|M\.?A\.?|M\.?B\.?A\.?|Ph\.?D\.?|Bachelor(?:'s)?|Master(?:'s)?|Associate(?:'s)?|Diploma)\b[^,;|]*", line)
        if degree or year:
            education.append(Education(institution=None, degree=degree.group(0).strip() if degree else None, field=None, year=year.group(0) if year else None))
    return Profile(
        name=name, email=email.group(0) if email else None, phone=phone.group(0).strip() if phone else None,
        skills=skills, education=education, experience=_experience(sections["experience"]),
        projects=[line.lstrip("-*• ") for line in sections["projects"] if len(line) > 2],
        certifications=[line.lstrip("-*• ") for line in sections["certifications"] if len(line) > 2],
        achievements=[line.lstrip("-*• ") for line in sections["achievements"] if len(line) > 2],
    )

class OCRUnavailable(RuntimeError):
    pass

def _ocr_pdf(data: bytes) -> str:
    if not importlib.util.find_spec("pytesseract") or not importlib.util.find_spec("pdf2image") or not shutil.which("tesseract") or not shutil.which("pdftoppm"):
        raise OCRUnavailable("This appears to be a scanned PDF. Optional OCR requires pytesseract, pdf2image, Tesseract, and Poppler.")
    from pdf2image import convert_from_bytes
    import pytesseract
    pages = convert_from_bytes(data, dpi=180, first_page=1, last_page=10, fmt="png")
    return "\n".join(pytesseract.image_to_string(page) for page in pages)[:100000]

@app.get("/health")
def health():
    ocr_ready = bool(importlib.util.find_spec("pytesseract") and importlib.util.find_spec("pdf2image") and shutil.which("tesseract") and shutil.which("pdftoppm"))
    return {"status": "ok", "parser": "pypdf", "ocrAvailable": ocr_ready, "embeddingModel": MODEL_NAME, "embeddingStatus": model_state()}

@app.post("/api/v1/parse-resume", response_model=ParsedResume)
async def parse_resume(file: UploadFile = File(...)):
    if file.content_type != "application/pdf" or not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(415, "Only PDF resumes are accepted")
    data = await file.read(10 * 1024 * 1024 + 1)
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(413, "PDF exceeds 10 MB")
    if not data.startswith(b"%PDF-"):
        raise HTTPException(400, "File is not a valid PDF")
    try:
        reader = PdfReader(io.BytesIO(data), strict=False)
        if reader.is_encrypted:
            raise HTTPException(400, "Encrypted PDFs cannot be processed")
        text = "\n".join(page.extract_text() or "" for page in reader.pages[:40])[:100000]
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422, "Could not read this PDF") from exc
    warnings: list[str] = []
    if len(re.sub(r"\s", "", text)) < 60:
        if os.getenv("OCR_ENABLED", "false").lower() in {"1", "true", "yes"}:
            try:
                text = _ocr_pdf(data)
                warnings.append("OCR was used; verify extracted details against the original resume.")
            except OCRUnavailable as exc:
                raise HTTPException(422, str(exc)) from exc
        if len(re.sub(r"\s", "", text)) < 20:
            raise HTTPException(422, "No readable resume text was found. The PDF may be scanned; enable OCR and install its optional dependencies.")
    warnings.append("Profile fields are extractive and may be incomplete. Verify them against the original resume.")
    return ParsedResume(profile=extract_profile(text), extractedText=text, warnings=warnings)

@app.post("/api/v1/analyze-job")
def analyze_job(body: JobDescription):
    text = body.description
    vocabulary = ["python", "typescript", "javascript", "react", "node.js", "express", "mongodb", "postgresql", "sql", "aws", "docker", "kubernetes", "redis", "java", "machine learning", "fastapi", "git", "azure", "gcp", "communication", "leadership", "testing", "security"]
    skills = [skill for skill in vocabulary if re.search(r"(?<!\w)" + re.escape(skill) + r"(?!\w)", text, re.I)]
    years = re.findall(r"(\d+)\+?\s*(?:years|yrs)", text, re.I)
    return {"requiredSkills": skills, "experienceYears": [int(year) for year in years], "summary": text[:360].strip(), "notice": "Extracted terms are suggestions. Confirm job requirements before assessing candidates."}

_SENSITIVE = re.compile(r"\b(?:caste|religion|religious|muslim|christian|jewish|hindu|buddhist|sikh|atheist|race|racial|ethnicity|ethnic|black|white|asian|hispanic|latino|latina|indigenous|gender|sex|male|female|man|men|woman|women|transgender|cisgender|nonbinary|non-binary|age|aged|born|young|energetic|digital\s+native|recent\s+graduate|native\s+speaker|disability|disabled|veteran|marital\s+status|nationality|citizenship|skin\s+color)\b", re.I)

def _job_related_text(value: str) -> str:
    # Drop complete sentences that mention protected traits; role-related evidence only.
    return " ".join(part.strip() for part in re.split(r"(?<=[.!?])\s+|\n+", value) if part.strip() and not _SENSITIVE.search(part))

@app.post("/api/v1/match")
def match_candidate(body: MatchRequest):
    job = body.job
    candidate = body.candidateEvidence
    # Candidate identity, contact, education and other personal fields are intentionally excluded.
    job_parts = [job.get("title", ""), job.get("description", ""), *(job.get("requiredSkills") or []), *(job.get("preferredSkills") or [])]
    candidate_parts = [*(candidate.get("skills") or []), *(candidate.get("experience") or []), *(candidate.get("projects") or [])]
    job_text = " ".join(_job_related_text(str(value)) for value in job_parts if value)
    evidence = " ".join(_job_related_text(str(value)) for value in candidate_parts if value)
    return semantic_similarity(job_text, evidence)
