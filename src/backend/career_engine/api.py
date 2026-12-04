import os
import tempfile
import uuid
from typing import List

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .career_recommender import recommend_careers
from .skill_gap import analyze_skill_gap
from .course_recommender import recommend_courses
from .roadmap_generator import generate_roadmap
from .resume_parser import extract_text_from_resume
from .resume_analyzer import analyze_resume_text
from .placement_predictor import get_predictor

app = FastAPI(title="CampusHire Career & ML Engine API", version="1.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5000",
        "http://127.0.0.1:5000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ManualSkillsRequest(BaseModel):
    skills: List[str]


class PlacementPredictionRequest(BaseModel):
    cgpa: float = Field(default=7.5, ge=0.0, le=10.0)
    tech_skills: List[str] = Field(default_factory=list)
    projects_count: int = Field(default=2, ge=0)
    internships_count: int = Field(default=0, ge=0)
    certifications_count: int = Field(default=1, ge=0)
    dsa_score: float = Field(default=65.0, ge=0.0, le=100.0)
    aptitude_score: float = Field(default=70.0, ge=0.0, le=100.0)
    communication_score: float = Field(default=72.0, ge=0.0, le=100.0)


def generate_career_report(student_skills: List[str]) -> dict:
    """Run career matching, skill-gap analysis, course suggestions, and roadmap generation."""
    matches = recommend_careers(student_skills)
    if not matches:
        return {"error": "No matching careers found."}

    top_career = matches[0]["career"]
    gap = analyze_skill_gap(student_skills, top_career)
    missing_required = gap.get("missing_required_skills", [])
    missing_preferred = gap.get("missing_preferred_skills", [])
    missing_skills = missing_required + missing_preferred

    courses = recommend_courses(missing_skills)
    roadmap = generate_roadmap(top_career)

    return {
        "student_skills": student_skills,
        "career_matches": matches,
        "top_career": top_career,
        "skill_gap": gap,
        "recommended_courses": courses,
        "roadmap": roadmap,
    }


@app.get("/health")
async def health_check():
    return {"status": "online", "service": "CampusHire Career & ML Engine"}


@app.post("/api/manual-flow")
async def process_manual_flow(request: ManualSkillsRequest):
    """Endpoint for Flow 1: Manual Skill Entry."""
    cleaned_skills = [s.strip() for s in request.skills if s.strip()]
    if not cleaned_skills:
        raise HTTPException(status_code=400, detail="No skills provided.")

    return generate_career_report(cleaned_skills)


@app.post("/api/resume-flow")
async def process_resume_flow(file: UploadFile = File(...)):
    """Endpoint for Flow 2: Resume Upload (.pdf or .docx) with ATS scoring & career report."""
    filename = file.filename or ""
    ext = os.path.splitext(filename)[1].lower()
    if ext not in {".pdf", ".docx"}:
        raise HTTPException(status_code=400, detail="Only PDF and DOCX files are supported.")

    temp_file_path = os.path.join(tempfile.gettempdir(), f"campushire_{uuid.uuid4().hex}{ext}")
    try:
        content = await file.read()
        with open(temp_file_path, "wb") as buffer:
            buffer.write(content)

        text = extract_text_from_resume(temp_file_path)
        if not text or not text.strip():
            raise HTTPException(
                status_code=422,
                detail="Could not extract readable text from resume. Ensure it is not a scanned image.",
            )

        analysis = analyze_resume_text(text)
        found_skills = analysis.get("skills_found", [])

        report = generate_career_report(found_skills) if found_skills else {
            "student_skills": [],
            "career_matches": [],
            "top_career": None,
            "skill_gap": {},
            "recommended_courses": {},
            "roadmap": [],
        }

        return {
            "filename": filename,
            "ats_score": analysis.get("ats_score", 0),
            "ats_strengths": analysis.get("ats_strengths", []),
            "ats_improvements": analysis.get("ats_improvements", []),
            "skill_count": analysis.get("skill_count", 0),
            **report,
        }
    finally:
        if os.path.exists(temp_file_path):
            os.remove(temp_file_path)


@app.post("/api/predict-placement")
async def predict_placement(request: PlacementPredictionRequest):
    """Predict placement probability and readiness tier using scikit-learn model."""
    predictor = get_predictor()
    return predictor.predict(
        cgpa=request.cgpa,
        tech_skills=request.tech_skills,
        projects_count=request.projects_count,
        internships_count=request.internships_count,
        certifications_count=request.certifications_count,
        dsa_score=request.dsa_score,
        aptitude_score=request.aptitude_score,
        communication_score=request.communication_score,
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("career_engine.api:app", host="127.0.0.1", port=8000, reload=True)
