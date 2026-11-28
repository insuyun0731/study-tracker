/*!
 * study-sync.js — 폰·태블릿 공부기록 동기화 (Supabase quiz_sync)
 *
 * 공개 publishable key 만 씁니다. 브라우저에서 돌아가는 공개 키이므로 비밀값이 아닙니다.
 * 병합 규칙은 js/study-core.js 의 mergeSyncState 가 담당하고, 여기서는 전송만 합니다.
 */
(function (root) {
  'use strict';

  var URL_BASE = 'https://rodxhpayhngqnovhkvdu.supabase.co';
  var PUBLISHABLE_KEY = 'sb_publishable_p1p98fSWfUK8g2zTP2GXGw_9Q4s6_MK';
  var SYNC_KEY = 'yooninsu1_study_tracker_v1';
  var ENDPOINT = URL_BASE + '/rest/v1/quiz_sync';
  var PUSH_DELAY_MS = 350;

  function canFetch() { return typeof root.fetch === 'function'; }

  function headers() {
    return {
      'apikey': PUBLISHABLE_KEY,
      'Authorization': 'Bearer ' + PUBLISHABLE_KEY,
      'Content-Type': 'application/json'
    };
  }

  function withPrefer(base, extra) {
    var out = {}, k;
    for (k in base) { if (Object.prototype.hasOwnProperty.call(base, k)) { out[k] = base[k]; } }
    for (k in extra) { if (Object.prototype.hasOwnProperty.call(extra, k)) { out[k] = extra[k]; } }
    return out;
  }

  function readError(res) {
    return res.text ? res.text().then(function (t) {
      return new Error('HTTP ' + res.status + ' ' + String(t || '').slice(0, 120));
    }) : Promise.resolve(new Error('HTTP ' + res.status));
  }

  /** 서버의 이 sync_key 행 하나를 가져온다. 없으면 null. */
  function pull() {
    if (!canFetch()) { return Promise.resolve(null); }
    var url = ENDPOINT + '?sync_key=eq.' + encodeURIComponent(SYNC_KEY) + '&select=sync_key,payload,updated_at';
    return root.fetch(url, { headers: headers(), cache: 'no-store' })
      .then(function (res) {
        if (!res || !res.ok) { return readError(res || { status: 0 }).then(function (e) { throw e; }); }
        return res.json();
      })
      .then(function (rows) {
        if (!Array.isArray(rows) || !rows.length) { return null; }
        var row = rows[0];
        if (!row || typeof row !== 'object') { return null; }
        return { payload: row.payload || null, updatedAt: row.updated_at || null };
      });
  }

  /** 현재 상태를 upsert 한다. { ok, updatedAt, error } */
  function push(payload) {
    if (!canFetch()) { return Promise.resolve({ ok: false, error: 'no-fetch' }); }
    var body = JSON.stringify([{ sync_key: SYNC_KEY, payload: payload }]);
    return root.fetch(ENDPOINT + '?on_conflict=sync_key', {
      method: 'POST',
      headers: withPrefer(headers(), { 'Prefer': 'resolution=merge-duplicates,return=representation' }),
      body: body
    })
      .then(function (res) {
        if (!res || !res.ok) { return readError(res || { status: 0 }).then(function (e) { throw e; }); }
        return res.json();
      })
      .then(function (rows) {
        var row = (Array.isArray(rows) && rows.length) ? rows[0] : null;
        return { ok: true, updatedAt: (row && row.updated_at) || null, error: null };
      })
      .catch(function (err) {
        return { ok: false, updatedAt: null, error: String((err && err.message) || err) };
      });
  }

  var queueTimer = null;
  var pending = null;

  /** 짧은 시간에 여러 번 저장해도 마지막 상태만 한 번 올린다. */
  function queuePush(buildPayload, onDone) {
    pending = { build: buildPayload, done: onDone };
    if (queueTimer) { return; }
    var run = function () {
      queueTimer = null;
      var job = pending;
      pending = null;
      if (!job) { return; }
      push(job.build()).then(function (res) {
        if (typeof job.done === 'function') { job.done(res); }
      });
    };
    try { queueTimer = root.setTimeout(run, PUSH_DELAY_MS); }
    catch (e) { run(); }
  }

  root.StudySync = {
    SYNC_KEY: SYNC_KEY,
    ENDPOINT: ENDPOINT,
    available: canFetch,
    pull: pull,
    push: push,
    queuePush: queuePush
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
