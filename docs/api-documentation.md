# Phase 13 — Candidate invitations

In Postman, set `baseUrl` to `http://localhost:3000` and set `organizationId` to your organization’s MongoDB ID. Use an owner or recruiter bearer token for the organization routes.

## Organization routes

Use `{{baseUrl}}/api/organizations/{{organizationId}}/invitations` as the collection URL.

| Method | Path relative to collection | Purpose |
| --- | --- | --- |
| POST | / | Issue a token and mark the candidate invited |
| GET | / | List by optional candidateId and assessmentId with page and limit |
| GET | /{{invitationId}} | Inspect status and expiry |
| POST | /{{invitationId}}/resend | Rotate a pending token and reset expiry. Send {} or {"expiresInHours":72} |
| PATCH | /{{invitationId}}/revoke | Close the invitation and return an invited candidate to applied |

Send this JSON to the collection URL with POST.

```json
{
  "candidateId": "{{candidateId}}",
  "assessmentId": "{{assessmentId}}",
  "expiresInHours": 72
}
```

Use an active application and a published assessment for the same job. Draft and published jobs are allowed. Expiry defaults to 72 hours and accepts whole hours from 1 through 720. The API requires MongoDB transaction support.

Save the 201 response's `invitation._id` as `invitationId` and keep `token` private. Only the hash is stored. Share the token manually. One pending invitation is allowed per application. Resend returns a new token and immediately invalidates the previous one. Expiry blocks verification immediately. The candidate stays invited until the invitation is closed or replaced. A new POST can replace an expired invitation directly.

## Candidate preview

Use POST `{{baseUrl}}/api/invitations/verify` with No Auth and JSON body `{"token":"{{token}}"}`. A valid token returns title, duration, question count and expiry. Preview is repeatable and does not start an attempt. After revocation, repeat the same request and expect 404.

## Candidate attempts

Use `{{baseUrl}}/api/attempts` and JSON bodies. Keep the invitation token private throughout the attempt. Send `{"token":"{{token}}"}` for each POST.

| Method | Path | Result |
| --- | --- | --- |
| POST | /start | Accept the invitation and retrieve questions. Repeating start resumes the same attempt. |
| POST | /resume | Retrieve questions, saved answers, deadline, remaining seconds and revision. |
| PATCH | /answers | Save one answer using the latest revision. |
| POST | /submit | Lock the saved answers and return a receipt. Retrying returns the same receipt. |

Example PATCH body for the first MCQ option

```json
{"token":"{{token}}","questionId":"{{questionId}}","revision":0,"answer":0}
```

For coding questions send a source string as `answer`. Use the revision returned in `attempt.revision` on each successive save. On a revision conflict, resume before retrying. Invitation expiry controls entry. Once started, the server uses the published duration. A late save returns 409.

The API checks deadlines on each attempt request, at server startup and 30 seconds after each background check finishes. If the candidate disconnects, the server grades the last saved answers and records the deadline as the submission time. Use POST /submit to retrieve the receipt for an already closed attempt.

## Submissions and automatic grading

Owners and recruiters use their bearer token with GET on the following paths.

| Path | Response |
| --- | --- |
| /api/organizations/{{organizationId}}/submissions | Closed attempts, newest first. Optional query parameters are candidateId, publicationId, page and limit. |
| /api/organizations/{{organizationId}}/submissions/{{attemptId}} | Assessment version, marks, question text, saved answers and outcomes. Use the attemptId from the submission receipt or _id from the list. |

The detail response includes `submission.sections` in published order. Each section lists its ID, title, total marks, earned marks, pending marks and counts of correct, incorrect, unanswered and pending questions. A coding result stays pending if its test count differs from the published test count or its passed count is invalid.

Submitting or closing an expired attempt stores the grade with the attempt. Each correct MCQ earns its published marks. Incorrect or blank answers earn zero. MCQ answers are zero-based option indexes. Nonblank code contributes to pendingMarks until execution is available. While grade.status is pending, earnedMarks is provisional and percentage is null. For older attempts that lack a stored grade, open the detail endpoint to calculate it from the original publication.

## Coding execution

With Docker Desktop running Linux containers, run these commands from the project root in PowerShell. The worker uses the existing backend dependencies and backend/.env. REDIS_URL defaults to redis://127.0.0.1:6379. Run the API in a separate terminal.

```powershell
npm.cmd install --prefix execution-worker
docker compose up -d redis
docker pull node:24-bookworm-slim
npm.cmd --prefix backend run worker
```

### Docker language selection

Set coding.language to the default. Optionally provide coding.allowedLanguages as a unique list including the default. Omitting it preserves single-language questions. Existing publications keep their saved settings. A starter template applies to the default language only.

Example coding fields for a question:

    "language": "javascript",
    "allowedLanguages": ["javascript", "typescript", "python", "java", "c", "cpp"]

PATCH /api/attempts/answers accepts language alongside token, revision, questionId and answer for coding questions. An omitted language reuses the saved choice or the published default. Resume returns languages keyed by question ID. The worker checks the selected language against the snapshot again. Recruiter submission details show the selected language.

| Language | Docker image | Answer format |
| --- | --- | --- |
| javascript, typescript | node:24-bookworm-slim | Define solve(...args) and return a JSON value |
| python | python:3.12-slim | Define solve(*args) and return a JSON value |
| java | eclipse-temurin:21-jdk-jammy | Main.java with Main.main, read a JSON array from stdin |
| c, cpp | gcc:14-bookworm | C17 or C++20 main, read a JSON array from stdin |

For [2,3], return 5 from solve or print 5 as the only JSON value on stdout. See backend/tests/languages.test.cjs for complete examples. Keep the JSON array brackets when parsing compiled inputs. All cases use the same expected JSON. Avoid debug output. Compiled languages get a separate 10-second compile timeout and a disposable 32 MiB writable /tmp in their container. The worker never runs a host compiler or calls a hosted execution API.

Pull the images for enabled languages before starting the worker. Missing images cause the job to stay pending. Restart the worker after updating its code. With all four images available, run from backend in PowerShell:

    $env:TEST_DOCKER_ALL = "1"
    node --import tsx --test tests/languages.test.cjs
    Remove-Item Env:TEST_DOCKER_ALL

The worker checks closed attempts every five seconds and puts only attempt IDs into BullMQ. Each public or hidden case runs in a fresh container with a four-second execution limit, 192 MiB of memory, a read-only filesystem, disabled networking and bounded stdout. Expected outputs stay in the worker. A question earns full marks only when every test passes. Recruiter submission details include passedTests and totalTests. Infrastructure failures leave the submission pending for retry. The worker also finds older closed attempts without stored grades.

Run the optional container tests after pulling the image.

```powershell
$env:TEST_DOCKER = "1"
npm.cmd --prefix backend test
```

## Phase 16.9 - Generate a draft from the question bank

Owners and recruiters can POST to `/api/organizations/{{organizationId}}/assessments/generate` with a Bearer JWT.

```json
{"jobId":"{{jobId}}","durationMinutes":30,"difficulty":"beginner","mcqCount":1,"codingCount":1}
```

The title defaults to the job title plus "assessment". Optional fields include title, description, instructions and skills. Each count defaults to zero. Request 1 to 100 questions overall. Supplied skills replace the job's required skills. Each active question must match the organization, difficulty and at least one skill (case-insensitive). Coding questions need public and hidden tests. Random selection excludes repeated question IDs within the draft. Repeated requests create independent drafts and may reuse questions.

A 201 response includes assessment._id, source "question-bank", totalMarks and nonempty sections. A 409 response indicates a closed job, insufficient matches or a failed publication check. No partial assessment is saved. Review with GET /api/organizations/{{organizationId}}/assessments/{{assessmentId}}/preview before publishing.

Run backend/tests/Phase16_9.postman_collection.json against a development API. It creates demo records and previews a 15-mark draft.
