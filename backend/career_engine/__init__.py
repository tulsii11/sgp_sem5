"""Career engine package exporting career matching, skill gap, resume, and roadmap helpers."""

from .career_profiles import CAREER_PROFILES, get_all_careers, get_career_profile
from .career_recommender import recommend_careers
from .skill_gap import analyze_skill_gap
from .course_recommender import recommend_courses
from .roadmap_generator import generate_roadmap
from .resume_parser import extract_text_from_pdf
from .resume_analyzer import KNOWN_SKILLS, analyze_resume_text

__all__ = [
    "CAREER_PROFILES",
    "get_all_careers",
    "get_career_profile",
    "recommend_careers",
    "analyze_skill_gap",
    "recommend_courses",
    "generate_roadmap",
    "extract_text_from_pdf",
    "KNOWN_SKILLS",
    "analyze_resume_text",
]
