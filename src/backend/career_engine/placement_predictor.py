import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler


def _build_training_data(n_samples: int = 1200, seed: int = 42):
    """Generate deterministic historical-style campus placement records for model training."""
    rng = np.random.default_rng(seed)

    cgpa = np.clip(rng.normal(7.7, 1.0, n_samples), 5.0, 10.0)
    tech_skills_count = rng.integers(1, 18, n_samples)
    projects_count = rng.integers(0, 8, n_samples)
    internships_count = rng.integers(0, 5, n_samples)
    certifications_count = rng.integers(0, 6, n_samples)
    dsa_score = np.clip(rng.normal(68, 16, n_samples), 15, 100)
    aptitude_score = np.clip(rng.normal(70, 14, n_samples), 20, 100)
    communication_score = np.clip(rng.normal(72, 13, n_samples), 25, 100)

    # Underlying placement readiness signal with realistic campus weights + noise
    readiness_score = (
        (cgpa - 5.0) * 9.5
        + tech_skills_count * 1.9
        + projects_count * 3.4
        + internships_count * 7.5
        + certifications_count * 1.5
        + dsa_score * 0.22
        + aptitude_score * 0.14
        + communication_score * 0.14
        + rng.normal(0, 5.0, n_samples)
    )

    placed = (readiness_score >= 68.0).astype(int)

    X = np.column_stack([
        cgpa,
        tech_skills_count,
        projects_count,
        internships_count,
        certifications_count,
        dsa_score,
        aptitude_score,
        communication_score,
    ])
    return X, placed


class PlacementPredictor:
    """Scikit-learn placement probability predictor trained once on initialization."""

    FEATURE_NAMES = [
        "cgpa",
        "tech_skills_count",
        "projects_count",
        "internships_count",
        "certifications_count",
        "dsa_score",
        "aptitude_score",
        "communication_score",
    ]

    def __init__(self):
        X, y = _build_training_data()
        self.pipeline = Pipeline([
            ("scaler", StandardScaler()),
            ("clf", RandomForestClassifier(
                n_estimators=150,
                max_depth=8,
                random_state=42,
            )),
        ])
        self.pipeline.fit(X, y)

    def predict(
        self,
        cgpa: float = 7.5,
        tech_skills: list | None = None,
        projects_count: int = 2,
        internships_count: int = 0,
        certifications_count: int = 1,
        dsa_score: float = 65.0,
        aptitude_score: float = 70.0,
        communication_score: float = 72.0,
    ) -> dict:
        skills_list = tech_skills or []
        skills_count = len(skills_list)

        features = np.array([[
            float(np.clip(cgpa, 0.0, 10.0)),
            float(max(skills_count, 0)),
            float(max(projects_count, 0)),
            float(max(internships_count, 0)),
            float(max(certifications_count, 0)),
            float(np.clip(dsa_score, 0.0, 100.0)),
            float(np.clip(aptitude_score, 0.0, 100.0)),
            float(np.clip(communication_score, 0.0, 100.0)),
        ]])

        prob_placed = float(self.pipeline.predict_proba(features)[0][1])
        probability_pct = int(round(np.clip(prob_placed * 100, 5, 98)))

        if probability_pct >= 80:
            readiness_level = "High Placement Readiness"
            target_package = "10 - 18 LPA"
            target_tiers = ["Tier-1 Product", "High-Growth Startups"]
        elif probability_pct >= 60:
            readiness_level = "Moderate Placement Readiness"
            target_package = "6 - 11 LPA"
            target_tiers = ["Mid-Tier Product", "Systems Consulting"]
        else:
            readiness_level = "Needs Skill & Project Boost"
            target_package = "4 - 7 LPA"
            target_tiers = ["Service & Consulting", "Trainee Programs"]

        strengths = []
        gaps = []

        if cgpa >= 8.0:
            strengths.append(f"Strong Academic CGPA ({cgpa})")
        elif cgpa < 7.0:
            gaps.append("Raise CGPA above 7.0 to unlock more drive cutoffs")

        if skills_count >= 6:
            strengths.append(f"Broad Tech Stack ({skills_count} skills)")
        else:
            gaps.append("Add core technical skills (SQL, Git, Frameworks)")

        if projects_count >= 3:
            strengths.append(f"Solid Project Portfolio ({projects_count} projects)")
        else:
            gaps.append("Build 2-3 deployed end-to-end projects")

        if internships_count >= 1:
            strengths.append(f"Industry Experience ({internships_count} internship(s))")
        else:
            gaps.append("Complete an internship or open-source contribution")

        if dsa_score >= 75:
            strengths.append("Strong Coding & DSA Foundation")
        else:
            gaps.append("Improve DSA & timed coding problem solving")

        return {
            "placement_probability": probability_pct,
            "placement_probability_label": f"{probability_pct}%",
            "readiness_level": readiness_level,
            "target_package": target_package,
            "target_company_tiers": target_tiers,
            "model_type": "RandomForestClassifier (scikit-learn)",
            "top_strengths": strengths[:4] or ["Foundational Academic Standing"],
            "recommended_gaps": gaps[:4] or ["System Design & Mock Interviews"],
        }


_predictor_instance: PlacementPredictor | None = None


def get_predictor() -> PlacementPredictor:
    global _predictor_instance
    if _predictor_instance is None:
        _predictor_instance = PlacementPredictor()
    return _predictor_instance
