/**
 * StarKid: сервер (отдельный проект Google Apps Script на аккаунте Евгения).
 * Развёртывание: веб-приложение, «Запуск от имени: я», «Доступ: все».
 *
 * Где лежат данные:
 *  - основная база (оба абонемента: английский и казахский) — в скрытом хранилище этого скрипта
 *    (Script Properties): её не видно на Google Диске, случайно не удалить;
 *  - резервные копии — JSON-файлы в папке «StarKid» на Диске владельца (раз в сутки при изменениях, хранятся 14 последних).
 *
 * Пускает владельца скрипта и тех, кого он вписал в свойство скрипта MEMBERS
 * (Настройки проекта → Свойства скрипта), в виде «почта=Имя», через запятую.
 * Имя владельца — свойство OWNER_NAME (по умолчанию «Евгений»).
 */
var CLIENT_ID = '40855097002-9cjvld1k8m0pr392tv7t2of63f6n4ehi.apps.googleusercontent.com';
var BACKUP_FOLDER = 'StarKid';
var BACKUP_PREFIX = 'starkid_backup_';
var BACKUP_KEEP = 14;
var BACKUP_EVERY_MS = 24 * 3600 * 1000;
var CHUNK = 3000;  // значение свойства — не больше 9 КБ, русские буквы занимают по 2 байта
var MAX_BYTES = 450000;
var TZ = 'Asia/Almaty';

function doGet() {
  return json_({ok: true, app: 'starkid', v: 1});
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse(e.postData.contents);
    var user = auth_(req.token);
    out = {ok: true, data: route_(user, req.action, req.payload || {})};
  } catch (err) {
    out = {ok: false, error: String(err && err.message || err)};
  }
  return json_(out);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- вход ---------- */
function owner_() {
  return String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
}

/** {почта: имя} всех, кого пускаем. */
function family_() {
  var p = PropertiesService.getScriptProperties();
  var fam = {};
  fam[owner_()] = p.getProperty('OWNER_NAME') || 'Евгений';
  String(p.getProperty('MEMBERS') || '').split(',').forEach(function (s) {
    var kv = s.split('='), mail = String(kv[0] || '').trim().toLowerCase();
    if (mail) fam[mail] = String(kv[1] || '').trim() || mail;
  });
  return fam;
}

function auth_(token) {
  if (!token) throw new Error('AUTH');
  var cache = CacheService.getScriptCache();
  var key = 't' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  var email = cache.get(key);
  if (!email) {
    var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), {muteHttpExceptions: true});
    if (r.getResponseCode() !== 200) throw new Error('AUTH');
    var info = JSON.parse(r.getContentText());
    if (info.aud !== CLIENT_ID) throw new Error('AUTH');
    if (!info.email || String(info.email_verified) !== 'true') throw new Error('AUTH');
    var left = Number(info.exp) - Math.floor(Date.now() / 1000);
    if (!(left > 0)) throw new Error('AUTH');
    email = String(info.email).toLowerCase();
    cache.put(key, email, Math.max(1, Math.min(3000, left)));
  }
  if (!family_()[email]) throw new Error('NOACCESS:' + email);
  return email;
}

/* ---------- скрытое хранилище ---------- */
function load_() {
  var p = PropertiesService.getScriptProperties();
  var n = Number(p.getProperty('n') || 0), s = '';
  for (var i = 0; i < n; i++) s += p.getProperty('d' + i) || '';
  return s ? JSON.parse(s) : {updatedAt: 0, data: null};
}

function store_(db) {
  var s = JSON.stringify(db), props = {}, n = Math.ceil(s.length / CHUNK);
  for (var i = 0; i < n; i++) props['d' + i] = s.slice(i * CHUNK, (i + 1) * CHUNK);
  var p = PropertiesService.getScriptProperties();
  var old = Number(p.getProperty('n') || 0);
  props.n = String(n);
  p.setProperties(props, false);
  for (var j = n; j < old; j++) p.deleteProperty('d' + j);
  maybeBackup_(db, false);
}

/* ---------- резервные копии на Диске ---------- */
function folder_() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('folderId'), f = null;
  if (id) {
    try { f = DriveApp.getFolderById(id); if (f.isTrashed()) f = null; } catch (e) { f = null; }
  }
  if (!f) {
    var it = DriveApp.getFoldersByName(BACKUP_FOLDER);
    f = it.hasNext() ? it.next() : DriveApp.createFolder(BACKUP_FOLDER);
  }
  p.setProperty('folderId', f.getId());
  return f;
}

function maybeBackup_(db, force) {
  var p = PropertiesService.getScriptProperties();
  var last = Number(p.getProperty('lastBackup') || 0);
  if (!force && Date.now() - last < BACKUP_EVERY_MS) return '';
  var name = BACKUP_PREFIX + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd_HH-mm') + '.json';
  var f = folder_();
  f.createFile(name, JSON.stringify({app: 'starkid', savedAt: new Date().toISOString(), updatedAt: db.updatedAt, by: db.by, data: db.data}, null, 1), 'application/json');
  p.setProperty('lastBackup', String(Date.now()));
  var files = [], fi = f.getFiles();
  while (fi.hasNext()) { var x = fi.next(); if (x.getName().indexOf(BACKUP_PREFIX) === 0) files.push(x); }
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(BACKUP_KEEP).forEach(function (x) { x.setTrashed(true); });
  return name;
}

/* ---------- синхронизация ----------
 * Телефон присылает время своего последнего изменения (updatedAt) и, если есть что отправить, свои данные (data).
 *  - его данные новее серверных — сохраняем;
 *  - на сервере новее — отдаём серверные, телефон берёт их;
 *  - первый вход на телефоне (first): если на сервере уже что-то есть, берём серверное, иначе сохраняем телефонное.
 */
function valid_(d) {
  if (!d || typeof d !== 'object' || !d.tracks || typeof d.tracks !== 'object') return false;
  var ok = true;
  ['en', 'kz'].forEach(function (k) {
    var t = d.tracks[k];
    if (!t || !t.current || !Array.isArray(t.current.workouts) || !Array.isArray(t.history)) ok = false;
  });
  return ok;
}

function route_(user, action, p) {
  var name = family_()[user];
  if (action === 'whoami') return {email: user, name: name};
  if (action !== 'sync') throw new Error('Неизвестное действие: ' + action);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var db = load_(), mine = Number(p.updatedAt) || 0, srv = Number(db.updatedAt) || 0;
    var hasSrv = !!db.data;
    var send = p.data && valid_(p.data) && JSON.stringify(p.data).length < MAX_BYTES;
    if (send && (p.first ? !hasSrv : mine > srv || !hasSrv)) {
      db = {updatedAt: Math.max(mine, 1), data: p.data, by: user, at: new Date().toISOString()};
      store_(db);
      return {saved: true, updatedAt: db.updatedAt, name: name};
    }
    if (hasSrv && (p.first || srv > mine)) return {updatedAt: srv, data: db.data, name: name};
    return {updatedAt: srv, name: name};
  } finally {
    lock.releaseLock();
  }
}

/** Запустить один раз вручную из редактора: проверить доступ к Диску и сделать первую копию. */
function setup() {
  var db = load_();
  Logger.log('Папка копий: ' + folder_().getName());
  if (db.data) Logger.log('Копия: ' + maybeBackup_(db, true));
  Logger.log('Пускаем: ' + Object.keys(family_()).join(', '));
}
