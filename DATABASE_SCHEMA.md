# SHIV — Database Schema (`shiv` MongoDB Atlas Database)

All collections live in the `shiv` database on MongoDB Atlas and are accessed exclusively server-side via Mongoose models with schema validation and indexes.

## Core Collections
1. **devices**: `deviceId`, `name`, `platform`, `tokenHash` (unique index), `status` (`approved` | `revoked`), `lastSeenAt`, `createdAt`.
2. **pairingTokens**: `codeHash` (unique), `tokenHash` (unique), `deviceNameHint`, `expiresAt` (TTL index), `usedAt`.
3. **userSettings**: Singleton owner profile (`division: "4CSE4"`, wake/sleep/bus/college timings, weekly timetable, `examModeEnabled`, `activeExamPeriod`, `notificationPrefs`, `dailyMissionLimit`).
4. **tasks**: `title`, `description`, `category`, `subjectId`, `priority` (`low` | `medium` | `high` | `critical`), `status` (`pending` | `in_progress` | `completed` | `missed`), `scope` (`daily` | `weekly` | `monthly`), `scheduledDate`, `dueDate`, `estimatedMinutes`, `isDailyMission`, `recurringRule`, `dependencies`, `completedAt`, `rescheduleCount`. Indexes on `{ status, scheduledDate }`, `{ dueDate }`.
5. **subjects**: `code`, `name`, `shortName`, `credits`, `color`, `professor`, `isExamPriority`.
6. **syllabusUnits**: `subjectId` (indexed), `unitNumber`, `title`, `topics` (`[{ title, subtopics, status, notes }]`), `completionPercent`, `source` (`manual` | `pdf_drop`).
7. **assignments**: `subjectId`, `title`, `description`, `dueDate` (indexed), `status` (`pending` | `in_progress` | `submitted`), `priority`, `sourceDropId`.
8. **exams**: `subjectId`, `examType` (`weekly` | `midterm` | `practical` | `final`), `title`, `examDate` (indexed), `syllabusUnits`, `readinessScore`.
9. **studySessions**: `taskId`, `subjectId`, `mode` (`focus` | `bus` | `sunday_deep` | `normal`), `startedAt`, `endedAt`, `durationMinutes`, `completed`, `notes`.
10. **learningGaps**: `area` (`DSA` | `DAA` | `Java` | `Python` | `DBMS` | `CN` | `Math` | `Other`), `topic`, `description`, `severity`, `status` (`open` | `revising` | `resolved`), `revisionCount`, `nextReviewDate`.
11. **leetcodeProblems**: `problemNumber` (unique index), `title`, `topic`, `difficulty` (`Easy` | `Medium` | `Hard`), `status` (`discussed` | `planned` | `attempted` | `solved` | `needs_revision`), `language` (`Java` | `Python`), `timeTakenMinutes`, `mistakes`, `notes`, `solvedAt`.
12. **codechefProgress**: `entryType` (`practice` | `contest` | `goal`), `problemCode`, `title`, `topic`, `status` (`attempted` | `solved`), `contestName`, `rating`, `ratingDelta`, `sessionDate`, `notes`.
13. **roadmapTopics**: `track` (`dsa` | `python` | `java`), `order`, `topic`, `theoryDone`, `implementationDone`, `questionsAttempted`, `questionsSolved`, `revisionNeeded`, `notes`.
14. **projects**: `title`, `category` (`android` | `web` | `python` | `experiment` | `github`), `status` (`idea` | `active` | `paused` | `shipped`), `repoUrl`, `stack`, `nextMilestone`, `notes`.
15. **techRadarItems**: `title`, `category` (`tech` | `opensource` | `hackathon` | `event` | `tool` | `resource`), `url`, `status` (`to_explore` | `exploring` | `applied`), `notes`, `eventDate`.
16. **dropZoneItems**: `inputType` (`text` | `image` | `pdf` | `link` | `code`), `rawContent`, `fileMeta`, `classification`, `confidence`, `extractedData`, `status` (`needs_review` | `applied` | `dismissed`), `appliedEntityRef`, `createdAt`.
17. **notifications**: `type`, `title`, `body`, `read`, `actionUrl`, `scheduledFor`, `sentAt`, `createdAt`.
18. **pushSubscriptions**: `deviceId`, `endpoint` (unique), `keys`, `active`.
19. **aiActionLogs**: `instruction`, `languageDetected`, `providerUsed`, `toolName`, `args`, `riskLevel` (`low` | `high`), `status` (`executed` | `pending_confirmation` | `undone` | `rejected` | `failed`), `beforeSnapshot`, `afterSnapshot`, `targetCollection`, `targetId`, `createdAt`.
20. **weeklyReports**: `weekStart`, `weekEnd`, `metrics`, `summary`, `recommendations`, `createdAt`.
