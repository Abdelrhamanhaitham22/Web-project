export function gradeCondition(details) {
  const score = Math.round((0.25 * details.cover + 0.35 * details.pages + 0.25 * details.binding + 0.15 * details.markings) * 100) / 100;
  const grade = details.missingPages || details.severeDamage
    ? "unacceptable"
    : score >= 85 ? "like_new" : score >= 65 ? "good" : score >= 40 ? "fair" : "unacceptable";
  return { score, grade };
}

export function conditionLabel(grade) {
  return ({ like_new: "Like New", good: "Good", fair: "Fair", unacceptable: "Unacceptable" })[grade] || "Condition pending";
}
