from fastapi import FastAPI, UploadFile, File, HTTPException
from pydantic import BaseModel
from typing import List, Optional
import os

from .career_recommender import recommend_careers
from .skill_gap import analyze_skill_gap
from .course_recommender import recommend_courses
from .roadmap_generator import generate_roadmap
from .resume_parser import extract_text_from_pdf
from .resume_analyzer import analyze_resume_text

app = FastAPI(title="Career Engine API")


class ManualSkillsRequest(BaseModel):
    skills: List[str]
    target_career: Optional[str] = None


def generate_career_report(student_skills: List[str], target_career: Optional[str] = None):
    """Run career recommendation, skill gap analysis, course suggestions, and roadmap."""
    matches = recommend_careers(student_skills)
    if not matches:
        return {"error": "No matching careers found."}

    top_career = target_career if target_career else matches[0]["career"]

    gap = analyze_skill_gap(student_skills, top_career)
    if "error" in gap:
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


@app.post("/api/manual-flow")
async def process_manual_flow(request: ManualSkillsRequest):
    """Receive JSON list of skills and return the full career report."""
    if not request.skills:
        raise HTTPException(status_code=400, detail="No skills provided.")

    return generate_career_report(request.skills, request.target_career)


@app.post("/api/resume-flow")
async def process_resume_flow(file: UploadFile = File(...)):
    """Receive a PDF resume, parse it, extract skills, and return the full career report."""
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")

    temp_file_path = f"temp_{os.path.basename(file.filename)}"
    with open(temp_file_path, "wb") as buffer:
        content = await file.read()
        buffer.write(content)

    try:
        text = extract_text_from_pdf(temp_file_path)
        analysis = analyze_resume_text(text)
        found_skills = analysis.get("skills_found", [])

        if not found_skills:
            return {"error": "No recognizable skills found in the resume."}

        return generate_career_report(found_skills)
    finally:
        if os.path.exists(temp_file_path):
            os.remove(temp_file_path)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
