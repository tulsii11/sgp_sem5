"""Unified FastAPI router exposing ML Placement Prediction and Career Engine endpoints."""

import os
import sys
import tempfile
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel

# Make backend/career_engine importable from ml_service
REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from career_engine import (  # noqa: E402
    analyze_resume_text,
    analyze_skill_gap,
    extract_text_from_pdf,
    generate_roadmap,
    get_all_careers,
    recommend_careers,
    recommend_courses,
)
from ml.predictor import get_placement_model, predict_placement_profile  # noqa: E402

router = APIRouter()


class PlacementPredictRequest(BaseModel):
    cgpa: float = 8.0
    branch: str = "CSE"
    attendance: float = 85.0
    dsa_problems_solved: int = 120
    aptitude_score: float = 68.0
    communication_score: float = 72.0
    projects_count: int = 3
    internships_count: int = 1
    certifications_count: int = 2
    hackathons_participated: int = 2
    competitive_programming_rating: int = 1250
    github_contributions: int = 180
    study_hours_per_week: int = 20
    soft_skills_score: float = 72.0
    leadership_experience: str = "Yes"
    college_tier: str = "Tier-2"
    techSkills: Optional[List[str]] = None


class ManualCareerRequest(BaseModel):
    skills: List[str]
    target_career: Optional[str] = None


class TextAnalyzeRequest(BaseModel):
    text: str
    filename: Optional[str] = None
    target_career: Optional[str] = None


def build_career_report(student_skills: List[str], target_career: Optional[str] = None) -> dict:
    """Compute career matches, skill gap analysis, course suggestions, and roadmap."""
    cleaned = [s.strip() for s in student_skills if s and s.strip()]
    if not cleaned:
        cleaned = ["python", "sql", "git"]

    matches = recommend_careers(cleaned)
    chosen_career = target_career if target_career and target_career in get_all_careers() else matches[0]["career"]

    gap = analyze_skill_gap(cleaned, chosen_career)
    missing = gap.get("missing_required_skills", []) + gap.get("missing_preferred_skills", [])
    courses = recommend_courses(missing)
    roadmap = generate_roadmap(chosen_career)

    return {
        "source": "ml_service",
        "student_skills": cleaned,
        "available_careers": get_all_careers(),
        "career_matches": matches,
        "top_career": chosen_career,
        "skill_gap": gap,
        "recommended_courses": courses,
        "roadmap": roadmap,
    }


def _extract_plain_text_fallback(raw_bytes: bytes) -> str:
    """Best-effort ASCII/UTF-8 text extraction when pypdf is unavailable or file is txt/docx."""
    return raw_bytes.decode("utf-8", errors="ignore")


@router.get("/api/status")
def service_status():
    model_loaded = False
    try:
        get_placement_model()
        model_loaded = True
    except Exception:
        model_loaded = False

    return {
        "status": "online",
        "modelLoaded": model_loaded,
        "careerEngineLoaded": True,
        "availableCareers": get_all_careers(),
    }


@router.post("/api/predict")
def predict_placement(request: PlacementPredictRequest):
    try:
        result = predict_placement_profile(request.model_dump())
        if request.techSkills:
            result["careerSummary"] = build_career_report(request.techSkills)["career_matches"][:3]
        return result
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Placement prediction failed: {exc}")


@router.post("/api/career/manual")
def career_manual_flow(request: ManualCareerRequest):
    if not request.skills:
        raise HTTPException(status_code=400, detail="Please provide at least one skill.")
    return build_career_report(request.skills, request.target_career)


@router.post("/api/career/analyze-text")
def career_analyze_text(request: TextAnalyzeRequest):
    analysis = analyze_resume_text(request.text)
    found_skills = analysis.get("skills_found", [])
    report = build_career_report(found_skills or ["python", "git"], request.target_career)
    ats_score = min(98, 55 + len(found_skills) * 5)
    return {
        **report,
        "filename": request.filename or "resume.txt",
        "skills_found": found_skills,
        "skill_count": len(found_skills),
        "ats_score": ats_score,
        "extracted_text_length": len(request.text or ""),
    }


@router.post("/api/career/resume")
async def career_resume_upload(
    file: UploadFile = File(...),
    target_career: Optional[str] = None,
):
    filename = file.filename or "resume.pdf"
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded resume file is empty.")

    text = ""
    if filename.lower().endswith(".pdf"):
        suffix = ".pdf"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(raw_bytes)
            tmp_path = tmp.name
        try:
            try:
                text = extract_text_from_pdf(tmp_path) or ""
            except ImportError:
                text = _extract_plain_text_fallback(raw_bytes)
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
    else:
        text = _extract_plain_text_fallback(raw_bytes)

    analysis = analyze_resume_text(text)
    found_skills = analysis.get("skills_found", [])
    report = build_career_report(found_skills or ["python", "sql", "git"], target_career)
    ats_score = min(98, 55 + len(found_skills) * 5)

    return {
        **report,
        "filename": filename,
        "skills_found": found_skills,
        "skill_count": len(found_skills),
        "ats_score": ats_score,
        "extracted_text_length": len(text),
    }
