/**
 * BoardPulse — LocalStorage persistence & state container
 */

import { BOARD_SOURCES, STREAMS_BY_BOARD, buildCustomBoardState } from './boardData2027.js';

export const STORAGE_KEY = 'boardpulse_state_v1';

export function createDefaultPresetState(now = new Date()) {
  const defaultStream = STREAMS_BY_BOARD['cbse-12'][0];
  return buildCustomBoardState({
    classLevel: '12',
    boardId: 'cbse',
    streamId: 'pure-science',
    selectedCoreIds: defaultStream.coreIds,
    selectedOptionalIds: ['computer-science'],
    now,
  });
}

export function hasSavedState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(parsed && parsed.onboardingCompleted === true && Array.isArray(parsed.exams));
  } catch {
    return false;
  }
}

export function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createDefaultPresetState();
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.exams) || !Array.isArray(parsed.milestones)) {
      return createDefaultPresetState();
    }
    return {
      version: 1,
      onboardingCompleted: Boolean(parsed.onboardingCompleted),
      presetId: parsed.presetId || 'custom',
      classLevel: parsed.classLevel || '12',
      boardId: parsed.boardId || 'cbse',
      streamId: parsed.streamId || 'pure-science',
      boardName: parsed.boardName || 'Board Examinations (2027)',
      sourceMeta: parsed.sourceMeta || BOARD_SOURCES[parsed.boardId] || BOARD_SOURCES.cbse,
      dailyMinutesBudget: Number(parsed.dailyMinutesBudget) || 180,
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      reminders: {
        enabled: Boolean(parsed.reminders?.enabled),
        daysBefore: Array.isArray(parsed.reminders?.daysBefore) ? parsed.reminders.daysBefore : [7, 3, 1],
        dailyNudgeTime: parsed.reminders?.dailyNudgeTime || '18:00',
      },
      exams: parsed.exams,
      milestones: parsed.milestones,
      studyLog: parsed.studyLog && typeof parsed.studyLog === 'object' ? parsed.studyLog : {},
    };
  } catch {
    return createDefaultPresetState();
  }
}

export function saveState(state) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in private browsing modes
  }
}

export function exportStateJson(state) {
  return JSON.stringify(state, null, 2);
}

export function parseImportedState(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || !Array.isArray(parsed.exams) || !Array.isArray(parsed.milestones)) {
    throw new Error('Backup file is missing required exams or milestones lists.');
  }
  return {
    version: 1,
    onboardingCompleted: true,
    presetId: parsed.presetId || 'imported',
    classLevel: parsed.classLevel || '12',
    boardId: parsed.boardId || 'other',
    streamId: parsed.streamId || 'custom',
    boardName: String(parsed.boardName || 'Board Examinations (2027)'),
    sourceMeta: parsed.sourceMeta || BOARD_SOURCES[parsed.boardId] || BOARD_SOURCES.other,
    dailyMinutesBudget: Number(parsed.dailyMinutesBudget) || 180,
    theme: parsed.theme === 'dark' ? 'dark' : 'light',
    reminders: {
      enabled: Boolean(parsed.reminders?.enabled),
      daysBefore: Array.isArray(parsed.reminders?.daysBefore) ? parsed.reminders.daysBefore : [7, 3, 1],
      dailyNudgeTime: parsed.reminders?.dailyNudgeTime || '18:00',
    },
    exams: parsed.exams,
    milestones: parsed.milestones,
    studyLog: parsed.studyLog && typeof parsed.studyLog === 'object' ? parsed.studyLog : {},
  };
}
