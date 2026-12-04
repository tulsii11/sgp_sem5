"""Placement prediction service wrapping the trained scikit-learn pipeline."""

from pathlib import Path
from typing import Any, Dict, List
import joblib
import pandas as pd


ML_DIR = Path(__file__).resolve().parent
MODEL_PATH = ML_DIR / "models" / "placement_model.joblib"

_cached_model = None


def _normalize_branch(branch: str) -> str:
    b = (branch or "CSE").strip()
    lower = b.lower()
    if "computer" in lower or "cse" in lower:
        return "CSE"
    if "information" in lower or lower == "it":
        return "IT"
    if "ece" in lower or "electronics" in lower:
        return "ECE"
    if "mech" in lower:
        return "Mechanical"
    if "civil" in lower:
        return "Civil"
    if "eee" in lower or "electrical" in lower:
        return "EEE"
    return b


def get_placement_model():
    """Load and cache the trained scikit-learn placement pipeline."""
    global _cached_model
    if _cached_model is not None:
        return _cached_model

    if not MODEL_PATH.exists():
        raise FileNotFoundError(f"Trained placement model not found at {MODEL_PATH}")

    _cached_model = joblib.load(MODEL_PATH)
    return _cached_model


def predict_placement_profile(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Run inference using the trained placement_model.joblib pipeline."""
    model = get_placement_model()

    cgpa = float(payload.get("cgpa", 8.0))
    attendance = float(payload.get("attendance", payload.get("attendance_percentage", 85.0)))
    dsa_solved = int(payload.get("dsa_problems_solved", 120))
    aptitude = float(payload.get("aptitude_score", 68))
    communication = float(payload.get("communication_score", 72))
    projects = int(payload.get("projects_count", payload.get("projectsCount", 3)))
    internships = int(payload.get("internships_count", payload.get("internshipsCount", 1)))
    certifications = int(payload.get("certifications_count", 2))
    open_source = float(payload.get("open_source_contributions", 5.0))
    github = int(payload.get("github_contributions", 180))
    linkedin = float(payload.get("linkedin_activity_score", 50.0))
    hackathons = int(payload.get("hackathons_participated", 2))
    cp_rating = int(payload.get("competitive_programming_rating", 1250))
    study_hours = int(payload.get("study_hours_per_week", 20))
    soft_skills = float(payload.get("soft_skills_score", 72))
    leadership = "Yes" if str(payload.get("leadership_experience", "Yes")).lower() in ("yes", "true", "1") else "No"
    extracurricular = int(payload.get("extracurricular_activities", 2))
    branch = _normalize_branch(payload.get("branch", "CSE"))

    row = {
        "Age": int(payload.get("age", 21)),
        "Gender": str(payload.get("gender", "Male")),
        "State": str(payload.get("state", "Gujarat")),
        "Branch": branch,
        "College_Tier": str(payload.get("college_tier", "Tier-2")),
        "CGPA": cgpa,
        "Attendance_Percentage": attendance,
        "DSA_Problems_Solved": dsa_solved,
        "Aptitude_Score": aptitude,
        "Communication_Score": communication,
        "Projects_Count": projects,
        "Internships_Count": internships,
        "Certifications_Count": certifications,
        "Open_Source_Contributions": open_source,
        "GitHub_Contributions": github,
        "LinkedIn_Activity_Score": linkedin,
        "Hackathons_Participated": hackathons,
        "Competitive_Programming_Rating": cp_rating,
        "Study_Hours_Per_Week": study_hours,
        "Soft_Skills_Score": soft_skills,
        "Leadership_Experience": leadership,
        "Extracurricular_Activities": extracurricular,
    }

    df = pd.DataFrame([row])
    pred_class = int(model.predict(df)[0])
    proba = model.predict_proba(df)[0]
    prob_percent = round(float(proba[1]) * 100, 1)

    if prob_percent >= 80:
        readiness = "High Placement Potential"
        target_package = "10 - 18 LPA"
        tiers = ["Tier-1 Product", "High-Growth Startups"]
    elif prob_percent >= 55:
        readiness = "Moderate Placement Readiness"
        target_package = "6 - 10 LPA"
        tiers = ["Mid-Tier Product", "IT Services & Consulting"]
    else:
        readiness = "Needs Focused Upskilling"
        target_package = "4 - 6.5 LPA"
        tiers = ["Core Services", "Internship-to-PPO Programs"]

    strengths: List[str] = []
    gaps: List[str] = []

    if cgpa >= 8.0:
        strengths.append(f"Strong Academic CGPA ({cgpa})")
    else:
        gaps.append("Raise CGPA toward 8.0+ cutoff")

    if dsa_solved >= 150:
        strengths.append(f"Solid DSA Practice ({dsa_solved} problems)")
    else:
        gaps.append("Solve 150+ DSA problems for technical rounds")

    if projects >= 3:
        strengths.append(f"Hands-on Project Portfolio ({projects} projects)")
    else:
        gaps.append("Build at least 3 deployed full-stack/ML projects")

    if internships >= 1:
        strengths.append(f"Industry Internship Exposure ({internships})")
    else:
        gaps.append("Gain internship or open-source experience")

    if not strengths:
        strengths.append("Consistent Academic Engagement")
    if not gaps:
        gaps.append("Focus on System Design & Mock Interviews")

    return {
        "source": "ml_service",
        "modelName": "placement_model.joblib",
        "predictedPlaced": bool(pred_class == 1),
        "probabilityPercent": prob_percent,
        "placementProbability": f"{round(prob_percent)}%",
        "readinessLevel": readiness,
        "targetPackage": target_package,
        "targetCompanyTiers": tiers,
        "estimatedConfidence": f"{max(proba[0], proba[1]) * 100:.1f}%",
        "strengths": strengths,
        "recommendedGaps": gaps,
        "featuresUsed": {
            "branch": branch,
            "cgpa": cgpa,
            "attendance": attendance,
            "dsaProblemsSolved": dsa_solved,
            "projectsCount": projects,
            "internshipsCount": internships,
            "certificationsCount": certifications,
        },
    }
