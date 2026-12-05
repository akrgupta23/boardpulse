/**
 * BoardPulse — Pure business logic module
 * Zero DOM dependencies so every calculation can be unit-tested deterministically.
 */

export const MS_PER_MINUTE = 60 * 1000;
export const MS_PER_HOUR = 60 * MS_PER_MINUTE;
export const MS_PER_DAY = 24 * MS_PER_HOUR;

/**
 * Format a Date as YYYY-MM-DD in local time.
 */
export function toDateKey(date = new Date()) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Parse a YYYY-MM-DD and optional HH:MM into a local Date object.
 */
export function parseLocalDateTime(dateStr, timeStr = '10:30') {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [year, month, day] = parts;
  const [hours = 10, minutes = 30] = (timeStr || '10:30').split(':').map(Number);
  return new Date(year, month - 1, day, Number.isNaN(hours) ? 10 : hours, Number.isNaN(minutes) ? 30 : minutes, 0, 0);
}

/**
 * Whole calendar days between now (start of day) and targetDateStr (start of day).
 */
export function calendarDaysUntil(dateStr, now = new Date()) {
  const target = parseLocalDateTime(dateStr, '00:00');
  if (!target) return 0;
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  return Math.round((target.getTime() - startOfNow.getTime()) / MS_PER_DAY);
}

/**
 * Live countdown breakdown to a target date + time.
 */
export function getCountdown(dateStr, timeStr = '10:30', now = new Date()) {
  const target = parseLocalDateTime(dateStr, timeStr);
  if (!target) {
    return {
      totalMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isPast: true,
      isToday: false,
      compactLabel: 'Invalid date',
    };
  }

  const diff = target.getTime() - now.getTime();
  const isToday = toDateKey(target) === toDateKey(now);

  if (diff <= 0) {
    return {
      totalMs: diff,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isPast: true,
      isToday,
      compactLabel: isToday ? 'In progress / Today' : 'Completed',
    };
  }

  const days = Math.floor(diff / MS_PER_DAY);
  const hours = Math.floor((diff % MS_PER_DAY) / MS_PER_HOUR);
  const minutes = Math.floor((diff % MS_PER_HOUR) / MS_PER_MINUTE);
  const seconds = Math.floor((diff % MS_PER_MINUTE) / 1000);

  return {
    totalMs: diff,
    days,
    hours,
    minutes,
    seconds,
    isPast: false,
    isToday,
    compactLabel: `${days}d ${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`,
  };
}

/**
 * Sort exams chronologically by date and time.
 */
export function sortExamsChronologically(exams) {
  return [...exams].sort((a, b) => {
    const da = parseLocalDateTime(a.date, a.time)?.getTime() ?? 0;
    const db = parseLocalDateTime(b.date, b.time)?.getTime() ?? 0;
    return da - db;
  });
}

/**
 * Get the next upcoming exam (strictly in the future relative to now).
 */
export function getNextUpcomingExam(exams, now = new Date()) {
  const sorted = sortExamsChronologically(exams);
  return sorted.find((exam) => {
    const dt = parseLocalDateTime(exam.date, exam.time);
    return dt && dt.getTime() > now.getTime();
  }) || null;
}

/**
 * Compute chapter progress and overdue statistics for a single exam/subject.
 */
export function calculateSubjectProgress(exam, now = new Date()) {
  const chapters = Array.isArray(exam?.chapters) ? exam.chapters : [];
  const total = chapters.length;
  const done = chapters.filter((c) => c.done).length;
  const pending = total - done;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  const todayKey = toDateKey(now);
  const overdueChapters = chapters.filter((c) => !c.done && c.targetDate && c.targetDate < todayKey);
  const dueTodayChapters = chapters.filter((c) => !c.done && c.targetDate === todayKey);

  const pendingSorted = chapters
    .filter((c) => !c.done)
    .sort((a, b) => (a.targetDate || '9999-12-31').localeCompare(b.targetDate || '9999-12-31'));

  return {
    total,
    done,
    pending,
    percent,
    overdueCount: overdueChapters.length,
    dueTodayCount: dueTodayChapters.length,
    nextDueChapter: pendingSorted[0] || null,
  };
}

/**
 * Calculate a transparent 0-100 readiness score per subject.
 * Factors:
 *  - Syllabus completion (up to 70 pts)
 *  - On-schedule adherence (up to 20 pts, reduced by overdue chapters)
 *  - Time buffer vs remaining workload (up to 10 pts)
 */
export function calculateReadinessScore(exam, now = new Date()) {
  const progress = calculateSubjectProgress(exam, now);
  const daysLeft = Math.max(0, calendarDaysUntil(exam.date, now));

  if (progress.total === 0) {
    return {
      score: 0,
      status: 'No Syllabus',
      tone: 'neutral',
      pacePerDay: 0,
      daysLeft,
    };
  }

  if (progress.percent === 100) {
    return {
      score: 100,
      status: 'Exam Ready',
      tone: 'success',
      pacePerDay: 0,
      daysLeft,
    };
  }

  // 1. Completion base (0..70)
  const completionPts = (progress.percent / 100) * 70;

  // 2. Schedule adherence (0..20)
  const overdueRatio = progress.overdueCount / progress.total;
  const schedulePts = Math.max(0, 20 * (1 - overdueRatio * 2.2));

  // 3. Pace / buffer score (0..10)
  const effectiveDays = Math.max(1, daysLeft - 2); // leave 2-day revision cushion
  const pacePerDay = Number((progress.pending / effectiveDays).toFixed(2));
  let bufferPts = 10;
  if (daysLeft <= 0) {
    bufferPts = 0;
  } else if (pacePerDay > 1.5) {
    bufferPts = 1;
  } else if (pacePerDay > 1.0) {
    bufferPts = 4;
  } else if (pacePerDay > 0.6) {
    bufferPts = 7;
  }

  const score = Math.max(0, Math.min(100, Math.round(completionPts + schedulePts + bufferPts)));

  let status = 'On Track';
  let tone = 'success';
  if (score >= 85) {
    status = 'Exam Ready';
    tone = 'success';
  } else if (score >= 60) {
    status = 'On Track';
    tone = 'success';
  } else if (score >= 38) {
    status = 'Needs Focus';
    tone = 'warning';
  } else {
    status = 'At Risk';
    tone = 'danger';
  }

  return {
    score,
    status,
    tone,
    pacePerDay,
    daysLeft,
  };
}

/**
 * Overall readiness across all upcoming exams.
 */
export function calculateOverallReadiness(exams, now = new Date()) {
  const active = exams.filter((e) => calendarDaysUntil(e.date, now) >= 0);
  if (active.length === 0) {
    return { score: 0, completedChapters: 0, totalChapters: 0, percent: 0 };
  }

  let scoreSum = 0;
  let completedChapters = 0;
  let totalChapters = 0;

  for (const exam of active) {
    const p = calculateSubjectProgress(exam, now);
    const r = calculateReadinessScore(exam, now);
    scoreSum += r.score;
    completedChapters += p.done;
    totalChapters += p.total;
  }

  return {
    score: Math.round(scoreSum / active.length),
    completedChapters,
    totalChapters,
    percent: totalChapters === 0 ? 0 : Math.round((completedChapters / totalChapters) * 100),
  };
}

/**
 * Adaptive rule-based "Today" study plan generator.
 * Ranks pending chapters from upcoming exams by urgency:
 *  - Overdue target dates get highest priority
 *  - Chapters due today get high priority
 *  - Soonest exams and subjects with higher remaining workload score higher
 * Recalculates immediately whenever chapters are marked done or budget changes.
 */
export function generateTodayPlan(exams, now = new Date(), dailyMinutesBudget = 180) {
  const todayKey = toDateKey(now);
  const candidates = [];

  for (const exam of exams) {
    const daysToExam = calendarDaysUntil(exam.date, now);
    if (daysToExam < 0) continue; // exam already passed

    const progress = calculateSubjectProgress(exam, now);
    const pendingChapters = (exam.chapters || []).filter((c) => !c.done);

    for (const chapter of pendingChapters) {
      const estMinutes = Math.max(20, Number(chapter.estMinutes) || 45);
      const targetDaysDelta = chapter.targetDate
        ? calendarDaysUntil(chapter.targetDate, now)
        : daysToExam;

      // Priority scoring model
      let urgencyScore = 0;
      const reasons = [];

      if (chapter.targetDate && chapter.targetDate < todayKey) {
        const overdueBy = Math.abs(targetDaysDelta);
        urgencyScore += 120 + Math.min(60, overdueBy * 12);
        reasons.push(`Target overdue by ${overdueBy}d`);
      } else if (chapter.targetDate === todayKey) {
        urgencyScore += 100;
        reasons.push('Scheduled for today');
      } else if (targetDaysDelta <= 3) {
        urgencyScore += 75 - targetDaysDelta * 5;
        reasons.push(`Target due in ${targetDaysDelta}d`);
      } else {
        urgencyScore += Math.max(10, 45 - targetDaysDelta * 0.6);
      }

      // Exam proximity weight
      if (daysToExam <= 7) {
        urgencyScore += 95;
        reasons.push(daysToExam === 0 ? 'Exam is today' : `Exam in ${daysToExam}d`);
      } else if (daysToExam <= 21) {
        urgencyScore += 65;
        reasons.push(`Exam in ${daysToExam}d`);
      } else if (daysToExam <= 45) {
        urgencyScore += 35;
        reasons.push(`Exam in ${daysToExam}d`);
      } else {
        urgencyScore += Math.max(5, 30 - daysToExam * 0.2);
        if (reasons.length === 0) reasons.push(`Exam in ${daysToExam}d`);
      }

      // Backlog weight (subjects further behind get a gentle boost)
      const remainingFraction = progress.total > 0 ? progress.pending / progress.total : 0.5;
      urgencyScore += Math.round(remainingFraction * 20);

      let priorityLevel = 'Scheduled';
      let priorityTone = 'neutral';
      if (urgencyScore >= 135) {
        priorityLevel = 'Critical';
        priorityTone = 'danger';
      } else if (urgencyScore >= 95) {
        priorityLevel = 'High Priority';
        priorityTone = 'warning';
      } else {
        priorityLevel = 'On Pace';
        priorityTone = 'success';
      }

      candidates.push({
        examId: exam.id,
        subject: exam.subject,
        examDate: exam.date,
        daysToExam,
        chapterId: chapter.id,
        chapterTitle: chapter.title,
        targetDate: chapter.targetDate || '',
        estMinutes,
        urgencyScore: Math.round(urgencyScore),
        priorityLevel,
        priorityTone,
        reason: reasons.slice(0, 2).join(' · '),
        isOverdue: Boolean(chapter.targetDate && chapter.targetDate < todayKey),
      });
    }
  }

  // Sort by highest urgency score, then soonest exam, then earliest target date
  candidates.sort((a, b) => {
    if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore;
    if (a.daysToExam !== b.daysToExam) return a.daysToExam - b.daysToExam;
    return (a.targetDate || '9999-12-31').localeCompare(b.targetDate || '9999-12-31');
  });

  // Pick a balanced set fitting the daily budget (avoid stacking >2 chapters from same subject when other subjects exist)
  const selected = [];
  const subjectCounts = {};
  let allocatedMinutes = 0;

  // First pass: respect subject diversity (max 2 per subject)
  for (const item of candidates) {
    if (allocatedMinutes + item.estMinutes > dailyMinutesBudget && selected.length >= 2) {
      continue;
    }
    const count = subjectCounts[item.examId] || 0;
    if (count >= 2 && candidates.length > selected.length + 2) {
      continue;
    }
    selected.push(item);
    subjectCounts[item.examId] = count + 1;
    allocatedMinutes += item.estMinutes;
    if (allocatedMinutes >= dailyMinutesBudget || selected.length >= 6) break;
  }

  // Second pass: if budget still has room, fill remaining highest-urgency items
  if (allocatedMinutes < dailyMinutesBudget - 25 && selected.length < 6) {
    const selectedIds = new Set(selected.map((s) => s.chapterId));
    for (const item of candidates) {
      if (selectedIds.has(item.chapterId)) continue;
      if (allocatedMinutes + item.estMinutes > dailyMinutesBudget + 15) continue;
      selected.push(item);
      selectedIds.add(item.chapterId);
      allocatedMinutes += item.estMinutes;
      if (allocatedMinutes >= dailyMinutesBudget || selected.length >= 6) break;
    }
  }

  return {
    tasks: selected,
    totalMinutes: allocatedMinutes,
    budgetMinutes: dailyMinutesBudget,
    totalPendingCount: candidates.length,
    overdueCount: candidates.filter((c) => c.isOverdue).length,
  };
}

/**
 * Smart Warnings Engine:
 * 1. Tight exam gaps (two upcoming exams within <= 2 calendar days)
 * 2. Subjects behind target dates (overdue chapters)
 * 3. Intense syllabus pace (> 1.2 pending chapters/day before exam)
 * 4. Imminent important dates (Practicals / Admit Card within 14 days and not yet completed)
 */
export function detectSmartWarnings(exams, milestones = [], now = new Date()) {
  const warnings = [];
  const upcomingExams = sortExamsChronologically(exams).filter(
    (e) => calendarDaysUntil(e.date, now) >= 0
  );

  // 1. Tight exam gaps
  for (let i = 0; i < upcomingExams.length - 1; i++) {
    const current = upcomingExams[i];
    const next = upcomingExams[i + 1];
    const d1 = parseLocalDateTime(current.date, '00:00');
    const d2 = parseLocalDateTime(next.date, '00:00');
    if (!d1 || !d2) continue;
    const gapDays = Math.round((d2.getTime() - d1.getTime()) / MS_PER_DAY);
    if (gapDays <= 2) {
      const gapText =
        gapDays === 0
          ? 'on the same day'
          : gapDays === 1
          ? 'back-to-back (1 day apart)'
          : 'only 2 days apart';
      warnings.push({
        id: `gap-${current.id}-${next.id}`,
        severity: gapDays <= 1 ? 'danger' : 'warning',
        category: 'Tight Exam Gap',
        title: `${current.subject} & ${next.subject} are ${gapText}`,
        detail: `Finish ${next.subject} revision before ${current.subject} (${current.date}) so you only need quick formula review in between.`,
        actionView: 'syllabus',
        actionExamId: next.id,
        actionLabel: `Review ${next.subject}`,
      });
    }
  }

  // 2. Behind target dates & 3. High syllabus pace
  for (const exam of upcomingExams) {
    const progress = calculateSubjectProgress(exam, now);
    const readiness = calculateReadinessScore(exam, now);

    if (progress.overdueCount > 0) {
      warnings.push({
        id: `overdue-${exam.id}`,
        severity: progress.overdueCount >= 3 || readiness.daysLeft <= 14 ? 'danger' : 'warning',
        category: 'Behind Target',
        title: `${exam.subject} has ${progress.overdueCount} overdue chapter${progress.overdueCount > 1 ? 's' : ''}`,
        detail: `${progress.done}/${progress.total} chapters done (${progress.percent}%). Next overdue topic: "${progress.nextDueChapter?.title || 'Pending chapter'}".`,
        actionView: 'syllabus',
        actionExamId: exam.id,
        actionLabel: 'Open Syllabus',
      });
    } else if (progress.pending > 0 && readiness.pacePerDay > 1.2) {
      warnings.push({
        id: `pace-${exam.id}`,
        severity: 'warning',
        category: 'Heavy Workload',
        title: `${exam.subject} needs ${readiness.pacePerDay} chapters/day`,
        detail: `${progress.pending} chapters left with ${readiness.daysLeft} days to exam. Consider auto-scheduling your remaining chapters.`,
        actionView: 'syllabus',
        actionExamId: exam.id,
        actionLabel: 'Re-plan Dates',
      });
    }
  }

  // 4. Imminent uncompleted milestones (within 14 days)
  for (const m of milestones) {
    if (m.completed) continue;
    const daysLeft = calendarDaysUntil(m.date, now);
    if (daysLeft >= 0 && daysLeft <= 14) {
      warnings.push({
        id: `milestone-${m.id}`,
        severity: daysLeft <= 3 ? 'danger' : 'warning',
        category: m.category || 'Milestone',
        title: `${m.title} is ${daysLeft === 0 ? 'today' : `in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`}`,
        detail: m.notes || `Scheduled for ${m.date}. Mark it complete once done.`,
        actionView: 'dates',
        actionExamId: null,
        actionLabel: 'View Dates',
      });
    }
  }

  // Sort danger before warning
  return warnings.sort((a, b) => {
    const rank = { danger: 0, warning: 1, info: 2 };
    return (rank[a.severity] ?? 2) - (rank[b.severity] ?? 2);
  });
}

/**
 * Evenly auto-schedule all pending chapters for an exam between today and (examDate - 3 days revision buffer).
 */
export function autoScheduleChapters(exam, now = new Date()) {
  const chapters = Array.isArray(exam?.chapters) ? exam.chapters : [];
  const pending = chapters.filter((c) => !c.done);
  if (pending.length === 0) return chapters;

  const daysUntilExam = Math.max(1, calendarDaysUntil(exam.date, now));
  const revisionBuffer = daysUntilExam > 6 ? 3 : daysUntilExam > 2 ? 1 : 0;
  const usableWindow = Math.max(1, daysUntilExam - revisionBuffer);

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const scheduleMap = new Map();

  pending.forEach((chapter, idx) => {
    const ratio = pending.length === 1 ? 0.5 : idx / (pending.length - 1);
    const offsetDays = Math.min(usableWindow, Math.round(ratio * usableWindow));
    const target = new Date(startOfToday.getTime() + offsetDays * MS_PER_DAY);
    scheduleMap.set(chapter.id, toDateKey(target));
  });

  return chapters.map((c) =>
    scheduleMap.has(c.id) ? { ...c, targetDate: scheduleMap.get(c.id) } : c
  );
}

/**
 * Study streak calculator from studyLog: { [YYYY-MM-DD]: numberOfChaptersCompleted }
 */
export function calculateStreak(studyLog = {}, now = new Date()) {
  const todayKey = toDateKey(now);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  // Build last 7 days array (oldest -> today)
  const last7Days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(startOfToday.getTime() - i * MS_PER_DAY);
    const key = toDateKey(d);
    const weekday = d.toLocaleDateString('en-US', { weekday: 'short' });
    last7Days.push({
      dateKey: key,
      label: weekday,
      count: Number(studyLog[key]) || 0,
      isToday: key === todayKey,
    });
  }

  // Count consecutive days ending today (or yesterday if today isn't logged yet)
  let currentStreak = 0;
  let cursorOffset = (Number(studyLog[todayKey]) || 0) > 0 ? 0 : 1;

  while (cursorOffset < 365) {
    const d = new Date(startOfToday.getTime() - cursorOffset * MS_PER_DAY);
    const key = toDateKey(d);
    if ((Number(studyLog[key]) || 0) > 0) {
      currentStreak += 1;
      cursorOffset += 1;
    } else {
      break;
    }
  }

  const todayCount = Number(studyLog[todayKey]) || 0;
  const weekTotal = last7Days.reduce((acc, day) => acc + day.count, 0);

  return {
    currentStreak,
    todayCount,
    weekTotal,
    last7Days,
  };
}

/**
 * Validate Exam form input. Never silently substitute empty required fields.
 */
export function validateExamInput({ subject, date, time }) {
  const errors = {};
  if (!subject || !subject.trim()) {
    errors.subject = 'Please enter a subject name.';
  } else if (subject.trim().length > 60) {
    errors.subject = 'Subject name must be under 60 characters.';
  }

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    errors.date = 'Please select a valid exam date.';
  }

  if (!time || !/^\d{2}:\d{2}$/.test(time)) {
    errors.time = 'Please choose an exam start time.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validate Milestone form input.
 */
export function validateMilestoneInput({ title, date, category }) {
  const errors = {};
  if (!title || !title.trim()) {
    errors.title = 'Please enter a milestone title.';
  }
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    errors.date = 'Please select a valid date.';
  }
  if (!category || !category.trim()) {
    errors.category = 'Please choose a category.';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Validate Chapter form input.
 */
export function validateChapterInput({ title, targetDate, estMinutes }) {
  const errors = {};
  if (!title || !title.trim()) {
    errors.title = 'Enter a chapter or topic name.';
  }
  if (!targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    errors.targetDate = 'Choose a target completion date.';
  }
  const mins = Number(estMinutes);
  if (Number.isNaN(mins) || mins < 15 || mins > 480) {
    errors.estMinutes = 'Estimated study time should be between 15 and 480 minutes.';
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Format local date/time into ICS local timestamp YYYYMMDDTHHMMSS
 */
function formatIcsDateTime(dateObj) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${dateObj.getFullYear()}${pad(dateObj.getMonth() + 1)}${pad(dateObj.getDate())}` +
    `T${pad(dateObj.getHours())}${pad(dateObj.getMinutes())}00`
  );
}

function escapeIcsText(str = '') {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/**
 * Generate a valid RFC 5545 .ics calendar file string containing all exams and milestones.
 */
export function generateICS(exams = [], milestones = [], boardName = 'Board Exams') {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BoardPulse//Board Exam Countdown//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(boardName)}`,
  ];

  const stamp = formatIcsDateTime(new Date());

  for (const exam of exams) {
    const start = parseLocalDateTime(exam.date, exam.time || '10:30');
    if (!start) continue;
    const end = new Date(start.getTime() + 3 * MS_PER_HOUR); // Standard 3-hour board exam
    const progress = calculateSubjectProgress(exam);
    lines.push(
      'BEGIN:VEVENT',
      `UID:exam-${exam.id}@boardpulse.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${formatIcsDateTime(start)}`,
      `DTEND:${formatIcsDateTime(end)}`,
      `SUMMARY:${escapeIcsText(`${exam.subject} Board Exam`)}`,
      `DESCRIPTION:${escapeIcsText(
        `${exam.code ? `Subject Code: ${exam.code} | ` : ''}Syllabus progress: ${progress.done}/${progress.total} chapters (${progress.percent}%).`
      )}`,
      'END:VEVENT'
    );
  }

  for (const m of milestones) {
    const start = parseLocalDateTime(m.date, '09:00');
    if (!start) continue;
    const end = new Date(start.getTime() + 2 * MS_PER_HOUR);
    lines.push(
      'BEGIN:VEVENT',
      `UID:milestone-${m.id}@boardpulse.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${formatIcsDateTime(start)}`,
      `DTEND:${formatIcsDateTime(end)}`,
      `SUMMARY:${escapeIcsText(`[${m.category}] ${m.title}`)}`,
      `DESCRIPTION:${escapeIcsText(m.notes || 'Board examination milestone')}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Build a direct "Add to Google Calendar" URL for a single exam or milestone.
 */
export function buildGoogleCalendarUrl({ title, date, time = '10:30', durationHours = 3, details = '' }) {
  const start = parseLocalDateTime(date, time);
  if (!start) return 'https://calendar.google.com/calendar/render?action=TEMPLATE';
  const end = new Date(start.getTime() + durationHours * MS_PER_HOUR);
  const dates = `${formatIcsDateTime(start)}/${formatIcsDateTime(end)}`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates,
    details,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
