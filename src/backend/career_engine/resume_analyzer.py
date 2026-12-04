import re

KNOWN_SKILLS = [
    # Languages
    "python", "java", "c++", "c", "c#", "javascript", "typescript", "r", "go", "rust",
    # Frontend & Web
    "html", "css", "react", "next.js", "angular", "vue", "tailwind css", "redux",
    # Backend & APIs
    "node.js", "express", "fastapi", "django", "flask", "spring boot", "rest api", "graphql",
    # Databases
    "sql", "mysql", "postgresql", "mongodb", "redis", "firebase",
    # Data & ML / AI
    "excel", "pandas", "numpy", "scikit-learn", "statistics", "data visualization",
    "tableau", "power bi", "machine learning", "deep learning", "nlp", "computer vision",
    "tensorflow", "pytorch", "generative ai", "llms", "mlops",
    # CS Fundamentals & Engineering
    "data structures", "algorithms", "system design", "software engineering", "agile",
    # DevOps & Cloud
    "git", "github", "docker", "kubernetes", "aws", "azure", "cloud", "ci/cd", "linux"
]

SKILL_ALIASES = {
    "reactjs": "react",
    "react.js": "react",
    "nodejs": "node.js",
    "nextjs": "next.js",
    "tailwindcss": "tailwind css",
    "rest apis": "rest api",
    "restful api": "rest api",
    "dsa": "data structures",
    "oop": "software engineering",
    "postgres": "postgresql",
    "powerbi": "power bi",
    "sklearn": "scikit-learn",
    "llm": "llms",
    "gen ai": "generative ai",
}

SPECIAL_SUBSTRING_SKILLS = {"c++", "c#", "node.js", "next.js", "ci/cd"}


def calculate_ats_score(text: str, skills_found: list) -> dict:
    """Compute a heuristic ATS compatibility score (0-100) and actionable feedback."""
    if not text or not text.strip():
        return {
            "ats_score": 0,
            "ats_strengths": [],
            "ats_improvements": ["Resume text could not be extracted. Ensure the PDF is text-based, not a scanned image."],
        }

    text_lower = text.lower()
    score = 0
    strengths = []
    improvements = []

    # 1. Contact & Online Presence (20 pts)
    has_email = bool(re.search(r"[\w.+-]+@[\w-]+\.[\w.-]+", text))
    has_phone = bool(re.search(r"(\+?\d[\d\s\-()]{8,15}\d)", text))
    has_links = any(k in text_lower for k in ("github", "linkedin", "portfolio"))
    if has_email:
        score += 8
    else:
        improvements.append("Include a professional email address.")
    if has_phone:
        score += 6
    else:
        improvements.append("Add a reachable phone number.")
    if has_links:
        score += 6
        strengths.append("Includes developer/professional links (GitHub/LinkedIn)")
    else:
        improvements.append("Add GitHub or LinkedIn profile links to boost recruiter trust.")

    # 2. Core Resume Sections (25 pts)
    section_checks = {
        "education": ("education", "b.tech", "b.e", "bachelor", "university", "cgpa", "gpa"),
        "experience": ("experience", "internship", "intern", "employment", "work history"),
        "projects": ("projects", "project"),
        "skills": ("skills", "technologies", "tech stack", "competencies"),
    }
    matched_sections = [
        sec for sec, keywords in section_checks.items()
        if any(kw in text_lower for kw in keywords)
    ]
    score += round((len(matched_sections) / len(section_checks)) * 25)
    if len(matched_sections) >= 3:
        strengths.append(f"Well-structured sections ({', '.join(matched_sections)})")
    else:
        missing_secs = [s for s in section_checks if s not in matched_sections]
        improvements.append(f"Add clear section headings for: {', '.join(missing_secs)}.")

    # 3. Technical Skill Coverage (30 pts)
    skill_pts = min(len(skills_found) * 3, 30)
    score += skill_pts
    if len(skills_found) >= 8:
        strengths.append(f"Strong technical keyword density ({len(skills_found)} recognized skills)")
    else:
        improvements.append("List more relevant technical tools, frameworks, and CS fundamentals.")

    # 4. Quantified Impact & Action Verbs (25 pts)
    metrics_matches = re.findall(r"\b\d+(?:\.\d+)?%|\b\d+\+?\s*(?:users|ms|x|projects|months|years)\b", text_lower)
    action_verbs = ("built", "developed", "designed", "implemented", "optimized", "led", "deployed", "reduced", "improved")
    verb_hits = sum(1 for v in action_verbs if re.search(r"\b" + v + r"\b", text_lower))

    impact_pts = min(len(metrics_matches) * 5, 15) + min(verb_hits * 2, 10)
    score += impact_pts
    if len(metrics_matches) >= 2:
        strengths.append("Quantifies achievements with measurable metrics")
    else:
        improvements.append("Quantify project outcomes with numbers/percentages (e.g., 'reduced latency by 30%').")

    if verb_hits < 3:
        improvements.append("Use stronger action verbs (Built, Designed, Deployed, Optimized).")

    final_score = min(max(int(score), 15), 99)
    return {
        "ats_score": final_score,
        "ats_strengths": strengths,
        "ats_improvements": improvements,
    }


def analyze_resume_text(text: str) -> dict:
    """Extract normalized technical skills and compute ATS readiness from resume text."""
    if not text:
        return {
            "skills_found": [],
            "skill_count": 0,
            "ats_score": 0,
            "ats_strengths": [],
            "ats_improvements": ["Empty resume content."],
        }

    text_lower = text.lower()
    skills_found = set()

    for skill in KNOWN_SKILLS:
        if skill in SPECIAL_SUBSTRING_SKILLS:
            if skill in text_lower:
                skills_found.add(skill)
            continue

        pattern = r"\b" + re.escape(skill) + r"\b"
        if re.search(pattern, text_lower):
            skills_found.add(skill)

    for alias, canonical in SKILL_ALIASES.items():
        if alias in SPECIAL_SUBSTRING_SKILLS:
            if alias in text_lower:
                skills_found.add(canonical)
        else:
            if re.search(r"\b" + re.escape(alias) + r"\b", text_lower):
                skills_found.add(canonical)

    sorted_skills = sorted(skills_found)
    ats = calculate_ats_score(text, sorted_skills)

    return {
        "skills_found": sorted_skills,
        "skill_count": len(sorted_skills),
        **ats,
    }
