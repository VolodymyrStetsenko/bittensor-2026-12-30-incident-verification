/** PASS / FAIL / INCOMPLETE collector. INCOMPLETE and FAIL both fail the run. */

export function createReport(section) {
  const rows = [];
  function add(status, id, text, evidence = "") {
    rows.push({ section, id, status, text, evidence });
    const line = `  ${status}  ${id}  ${text}${evidence ? `  [${evidence}]` : ""}`;
    console.log(line);
  }
  return {
    rows,
    pass(id, text, evidence) { add("PASS", id, text, evidence); },
    fail(id, text, evidence) { add("FAIL", id, text, evidence); },
    incomplete(id, text, evidence) { add("INCOMPLETE", id, text, evidence); },
    expect(id, text, ok, evidence) {
      if (ok) add("PASS", id, text, evidence);
      else add("FAIL", id, text, evidence);
    },
    summary() {
      const count = (status) => rows.filter((row) => row.status === status).length;
      return { pass: count("PASS"), fail: count("FAIL"), incomplete: count("INCOMPLETE"), rows };
    },
  };
}

export function exitCode(summaries) {
  return summaries.some((item) => item.fail > 0 || item.incomplete > 0) ? 1 : 0;
}
