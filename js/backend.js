/* Rànquing compartit, perfil i desat al núvol amb Google (Firebase).
 * Si COMBINA_CONFIG.firebase és null, l'app funciona en mode local.
 *
 * Estructura a Firestore:
 *   days/{AAAA-MM-DD}/scores/{uid} → { name, avatar, total, exact, levels:[p1..p5], at }   (públic: sense operacions)
 *   players/{uid}                   → { name, avatar, sum, days, best, last, updatedAt }
 *   saves/{uid}                     → { data: "<progrés local en JSON>", at }   (privat)
 *   stats/{AAAA-MM-DD}              → { s, n, sum }   (recompte anònim: qui comença, qui acaba i la suma de punts)
 */
(function (global) {
  'use strict';

  var cfg = global.COMBINA_CONFIG || {};
  var enabled = !!(cfg.firebase && global.firebase);
  var auth = null, db = null, user = null, listeners = [], lite = null;

  /* Àlies per defecte: un savi i un número fix derivat de l'uid (mai el nom real del compte de Google) */
  var SAVIS = ['Pitàgores', 'Hipàtia', 'Arquimedes', 'Noether', 'Gauss', 'Euclides', 'Fibonacci', 'Lovelace'];
  function alias(uid) {
    var h = 0, s = String(uid || '');
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return SAVIS[h % SAVIS.length] + ' ' + (100 + (Math.floor(h / SAVIS.length) % 900));
  }
  // Nom per defecte que fèiem servir abans (nom real de Google abreujat, «Joan G.»): es substitueix per un àlies
  function oldShortName(name) {
    var p = String(name || '').trim().split(/s+/);
    return p.length > 1 ? p[0] + ' ' + p[p.length - 1].charAt(0) + '.' : p[0];
  }
  // Mateix filtre que les regles de Firestore (validName): si no el passa, no es podria desar cap puntuació
  /* Paraules malsonants (10/12/2026): l'àlies no es pot desar; si n'hi ha cap de desat, als altres els surt
   * «Jugador» i l'app del mateix jugador el canvia per un àlies de savi. Es mira paraula per paraula
   * (sense accents i amb 0→o, 1→i, 3→e, 4→a…), perquè no caiguin noms com Pollastre, Conyac o Maricel. */
  var MAL_DINS = /polla(?!str)|merd|mierd|gilipoll|fuck|cabron|cojon|collon|imbecil|subnormal|retrasad|hitler|porn|follador|pajer|zorra|mamon|mamada|maricon|chupamela|chupala|filldeputa|hij[oa]deputa|hijaputa/;
  var MAL_INICI = /^(puta|puto|putes|putos|putas|putero|cony(?!ac)|cono$|cabro$|penes?$|pito$|culo$|cul$|tetas?$|tetes$|verga|follar|folla$|joder|jodete|hdp$|fdp$|nazi|marica|shit|dick|bitch|cunt|pussy|sexo|pixa$|idiota)/;
  function malsonant(name) {
    var s = String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[0-7]/g, function (c) { return 'oizeasgt'[c]; });
    var w = s.split(/[^a-z]+/).filter(Boolean);
    if (w.length > 2 && w.every(function (x) { return x.length === 1; })) w = [w.join('')];  // p o l l a
    return w.some(function (x) { return MAL_DINS.test(x) || MAL_INICI.test(x); });
  }
  function badName(name) { return /@/.test(name) || /\d{4,}/.test(name) || /www|http|\.(com|cat|es|net|org)/i.test(name) || malsonant(name); }
  function looksReal(name, u) {
    var dn = String((u && u.displayName) || '').trim();
    return !!dn && (name === dn || name === oldShortName(dn));
  }
  // Tots els dies de repte fins avui (per actualitzar l'àlies a l'historial del rànquing)
  function allDays() {
    var P = global.Puzzle, out = [];
    if (!P || !cfg.startDate) return out;
    for (var k = cfg.startDate, i = 0; k <= P.dayKey() && i < 5000; k = P.addDays(k, 1), i++) out.push(k);
    return out;
  }
  // Canvia nom i avatar a totes les puntuacions publicades i n'esborra les operacions (ja no són públiques)
  function renameScores(uid, name, avatar) {
    var del = global.firebase.firestore.FieldValue.delete();
    return Promise.all(allDays().map(function (k) {
      var ref = db.collection('days').doc(k).collection('scores').doc(uid);
      return ref.get().then(function (d) {
        if (!d.exists) return;
        var x = d.data(), up = {}, rm = {};
        if (x.name !== name) up.name = name;
        if ((x.avatar || '') !== (avatar || '')) up.avatar = avatar || '';
        if ('exprs' in x) rm.exprs = del;
        if ('photo' in x) rm.photo = del;
        // En dues passes: si les regles encara no permeten esborrar camps, almenys el nom canvia
        var p = Object.keys(up).length ? ref.update(up) : Promise.resolve();
        return p.then(function () { if (Object.keys(rm).length) return ref.update(rm).catch(function () {}); });
      }).catch(function () { /* opcional */ });
    }));
  }
  function ts() { return global.firebase.firestore.FieldValue.serverTimestamp(); }
  function notify() { listeners.forEach(function (fn) { fn(user); }); }

  if (enabled) {
    try {
      global.firebase.initializeApp(cfg.firebase);
      auth = global.firebase.auth();
      db = global.firebase.firestore();
      auth.onAuthStateChanged(function (u) {
        if (!u) { user = null; return notify(); }
        // Convidat amb nom (inici anònim): surt al rànquing però no té compte de Google
        var prevName = user && user.uid === u.uid ? user.name : '';
        // Mai no fem servir el nom ni la foto del compte de Google: només un àlies
        user = { uid: u.uid, anon: !!u.isAnonymous, name: u.isAnonymous ? (prevName || 'Convidat') : alias(u.uid),
          photo: '', avatar: '' };
        // Perfil personalitzat (nom i avatar), si n'hi ha
        db.collection('players').doc(u.uid).get().then(function (d) {
          var x = d.exists ? d.data() : {};
          if (x.name) user.name = x.name;
          if (x.avatar) user.avatar = x.avatar;
          // Nom canviat per privadesa (neteja del 23/11/2026): l'app ho avisa un cop
          if (x.aliasNotice) user.aliasNotice = true;
          // Perfils antics amb el nom real de Google: passen a un àlies (perfil i historial del rànquing)
          if (x.name && ((!u.isAnonymous && looksReal(x.name, u)) || badName(x.name))) {
            user.name = alias(u.uid);
            return db.collection('players').doc(u.uid).set({ name: user.name, updatedAt: ts() }, { merge: true })
              .then(function () { return renameScores(u.uid, user.name, user.avatar); });
          }
        }).catch(function () { /* sense perfil */ }).then(notify);
      });
    } catch (e) {
      console.warn('Firebase no s’ha pogut iniciar:', e);
      enabled = false;
    }
  }

  // Firestore Lite (per a les consultes de recompte), carregat només quan cal
  function liteDb() {
    var V = 'https://www.gstatic.com/firebasejs/10.12.2/';
    if (!lite) {
      lite = Promise.all([import(V + 'firebase-app.js'), import(V + 'firebase-firestore-lite.js')]).then(function (m) {
        var app = m[0].initializeApp(cfg.firebase, 'stats');
        return { F: m[1], db: m[1].getFirestore(app) };
      });
      lite.catch(function () { lite = null; });
    }
    return lite;
  }
  function scoresOf(dayKey) { return db.collection('days').doc(dayKey).collection('scores'); }
  function withUid(d) { var x = d.data(); x.uid = d.id; if (x.name && malsonant(x.name)) x.name = 'Jugador'; return x; }

  /* Ordre dels rànquings: més punts i, si empaten, més estrelles ★ */
  function starCount(x) { return Array.isArray(x.stars) ? x.stars.filter(Boolean).length : x.stars || 0; }
  function byRank(a, b) { return b.total - a.total || starCount(b) - starCount(a); }
  /* Si la llista arriba al límit de 100, l'empat del final pot quedar tallat: es demana sencer per
   * triar-ne els que tenen més estrelles. Si falla, la llista tal com ha arribat. */
  function tieGroup(q, field, base) {
    if (q.docs.length < 100) return Promise.resolve(q.docs);
    var last = q.docs[q.docs.length - 1].data()[field];
    return base.where(field, '==', last).limit(200).get().then(function (t) {
      return q.docs.filter(function (d) { return d.data()[field] !== last; }).concat(t.docs);
    }, function () { return q.docs; });
  }

  var Backend = {
    get enabled() { return enabled; },
    get user() { return user; },
    aliasFor: alias,
    malsonant: malsonant,
    isAlias: function (n) { return new RegExp('^(' + SAVIS.join('|') + ') \\d{3}$').test(n || ''); },

    onAuth: function (fn) { listeners.push(fn); if (!enabled) fn(null); },

    /* Convidat que vol sortir al rànquing: compte anònim amb el nom que triï */
    guestJoin: function (name, avatar) {
      if (!enabled) return Promise.reject(new Error('Rànquing no configurat'));
      var go = auth.currentUser ? Promise.resolve({ user: auth.currentUser }) : auth.signInAnonymously();
      return go.then(function (cred) {
        var u = cred.user;
        user = { uid: u.uid, anon: !!u.isAnonymous, name: name, photo: '', avatar: avatar || '' };
        return db.collection('players').doc(u.uid).set({ name: name, avatar: avatar || '', updatedAt: ts() }, { merge: true });
      }).then(function () { notify(); return user; });
    },

    signIn: function () {
      if (!enabled) return Promise.reject(new Error('Rànquing no configurat'));
      var provider = new global.firebase.auth.GoogleAuthProvider();
      var cur = auth.currentUser;
      // Si ja jugava com a convidat amb nom, s'hi vincula Google i es conserven les puntuacions
      if (cur && cur.isAnonymous) {
        return cur.linkWithPopup(provider).then(function (r) {
          // Mateix uid: es manté el nom triat; només deixa de ser convidat (onAuthStateChanged no salta)
          var u = r.user;
          user = { uid: u.uid, anon: false, name: (user && user.name) || alias(u.uid),
            photo: '', avatar: (user && user.avatar) || '' };
          notify();
          return r;
        }).catch(function (e) {
          if (e && e.code === 'auth/credential-already-in-use' && e.credential) return auth.signInWithCredential(e.credential);
          if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) return cur.linkWithRedirect(provider);
          throw e;
        });
      }
      return auth.signInWithPopup(provider).catch(function (e) {
        if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) {
          return auth.signInWithRedirect(provider);
        }
        throw e;
      });
    },

    signOut: function () { return enabled ? auth.signOut() : Promise.resolve(); },
    // Resultat (o error) d'un inici de sessió per redirecció, en tornar a la pàgina
    redirectResult: function () { return enabled ? auth.getRedirectResult() : Promise.resolve(null); },

    /* Dret de supressió (art. 17 RGPD): esborra el perfil, totes les puntuacions, el progrés desat
     * i el mateix compte de Firebase. dayKeys = tots els dies en què podria haver jugat.
     * Les regles només deixen esborrar una puntuació si el perfil s'esborra en la mateixa operació
     * o ja no existeix (així no es pot «tornar a jugar» un dia esborrant-ne només la puntuació). */
    deleteAccount: function (dayKeys, groups) {
      if (!enabled || !auth.currentUser) return Promise.reject(new Error('No hi ha cap sessió iniciada'));
      var u = auth.currentUser, uid = u.uid;
      var refs = [db.collection('players').doc(uid), db.collection('saves').doc(uid)]
        .concat((dayKeys || []).map(function (k) { return scoresOf(k).doc(uid); }));
      var chunks = [];
      for (var i = 0; i < refs.length; i += 400) chunks.push(refs.slice(i, i + 400));
      // Google demana haver entrat fa poc per esborrar un compte: es confirma primer (dins del clic,
      // perquè el navegador no bloquegi la finestra) i després s'esborra tot
      var pre = u.isAnonymous ? Promise.resolve()
        : u.reauthenticateWithPopup(new global.firebase.auth.GoogleAuthProvider());
      return pre.then(function () {
        // Primer surt de tots els grups (si fallés, el compte no s'esborra a mitges)
        return Promise.all((groups || []).map(function (c) { return Backend.leaveGroup(c); }));
      }).then(function () {
        return chunks.reduce(function (p, list) {
          return p.then(function () { var b = db.batch(); list.forEach(function (r) { b.delete(r); }); return b.commit(); });
        }, Promise.resolve());
      }).then(function () { return u.delete(); })
        .then(function () { user = null; notify(); });
    },

    /* Desa el resultat del dia (només una vegada per dia) */
    submitDay: function (dayKey, result) {
      if (!enabled || !user) return Promise.resolve(false);
      var scoreRef = scoresOf(dayKey).doc(user.uid);
      var playerRef = db.collection('players').doc(user.uid);
      var today = starCount(result);
      var desa = function (ambEstrelles) { return db.runTransaction(function (tx) {
        return Promise.all([tx.get(scoreRef), tx.get(playerRef)]).then(function (r) {
          if (r[0].exists) return false;
          var p = r[1].exists ? r[1].data() : {};
          // El nom desat al perfil mana (p. ex. si s'ha canviat per privadesa amb la pàgina oberta)
          if (p.name) user.name = p.name;
          if (p.avatar) user.avatar = p.avatar;
          tx.set(scoreRef, {
            name: user.name, avatar: user.avatar || '', total: result.total, exact: result.exact,
            stars: result.stars || [false, false, false, false, false], levels: result.levels, at: ts()
          });
          // Setmana (de dilluns) i mes del repte: si n'ha començat un de nou, la suma torna a zero
          var wk = Backend.weekOf(dayKey), mo = Backend.monthOf(dayKey);
          var sameWk = p.wk === wk, sameMo = p.mo === mo;
          // Quan comença una setmana o un mes nou, l'anterior es guarda a pwk/pmo (per saber qui va
          // acabar al podi encara que ja hagi començat a jugar el període següent)
          var prev = {};
          if (p.wk && !sameWk) { prev.pwk = p.wk; prev.pwkSum = p.wkSum || 0; if (ambEstrelles) prev.pwkStars = p.wkStars || 0; }
          if (p.mo && !sameMo) { prev.pmo = p.mo; prev.pmoSum = p.moSum || 0; if (ambEstrelles) prev.pmoStars = p.moStars || 0; }
          tx.set(playerRef, Object.assign(prev, {
            name: user.name, avatar: user.avatar || '',
            sum: (p.sum || 0) + result.total, days: (p.days || 0) + 1,
            best: Math.max(p.best || 0, result.total), last: dayKey, updatedAt: ts(),
            wk: wk, wkSum: (sameWk ? p.wkSum || 0 : 0) + result.total, wkDays: (sameWk ? p.wkDays || 0 : 0) + 1,
            mo: mo, moSum: (sameMo ? p.moSum || 0 : 0) + result.total, moDays: (sameMo ? p.moDays || 0 : 0) + 1
          }, ambEstrelles ? {
            // Estrelles del període, per desempatar. Si el perfil encara no les tenia, les del progrés desat
            wkStars: !sameWk ? today : p.wkStars == null ? Math.max(today, result.wkStars || 0) : p.wkStars + today,
            moStars: !sameMo ? today : p.moStars == null ? Math.max(today, result.moStars || 0) : p.moStars + today
          } : {}), { merge: true });
          return true;
        });
      }); };
      // El desempat no pot fer perdre mai una puntuació: si les regles no accepten les estrelles, es desa sense
      return desa(true).catch(function (e) {
        if (e && e.code === 'permission-denied') return desa(false);
        throw e;
      });
    },

    /* Canvia el nom i l'avatar públics (i els d'avui, si ja hi ha puntuació) */
    saveProfile: function (name, avatar, dayKey) {
      if (!enabled || !user) return Promise.reject(new Error('Cal iniciar la sessió'));
      var data = { name: name, avatar: avatar || '', updatedAt: ts() };
      return db.collection('players').doc(user.uid).set(data, { merge: true }).then(function () {
        user.name = name; user.avatar = avatar || '';
        // El nou àlies substitueix l'antic a tot l'historial del rànquing (no només avui)
        return renameScores(user.uid, name, avatar);
      });
    },

    /* Progrés complet (ratxa, segells, dies…), privat de cada jugador */
    loadSave: function () {
      if (!enabled || !user) return Promise.resolve(null);
      return db.collection('saves').doc(user.uid).get().then(function (d) {
        if (!d.exists) return null;
        try { return JSON.parse(d.data().data); } catch (e) { return null; }
      });
    },
    pushSave: function (obj) {
      if (!enabled || !user) return Promise.resolve();
      return db.collection('saves').doc(user.uid).set({ data: JSON.stringify(obj), at: ts() });
    },

    /* Recompte anònim del dia: quantes persones l'han acabat i la suma dels seus punts.
     * stats/{AAAA-MM-DD} → { n, sum }. Sense cap nom ni identificador; també compta els convidats. */
    countStart: function (dayKey) {
      if (!enabled) return Promise.reject(new Error('sense Firebase'));
      return db.collection('stats').doc(dayKey).set({ s: global.firebase.firestore.FieldValue.increment(1) }, { merge: true });
    },
    countPlayer: function (dayKey, total) {
      if (!enabled) return Promise.reject(new Error('sense Firebase'));
      var inc = global.firebase.firestore.FieldValue.increment;
      return db.collection('stats').doc(dayKey).set({ n: inc(1), sum: inc(total) }, { merge: true });
    },
    /* Avisos de les 9:00: push/{id} = { endpoint, p256dh, auth, at }. L'id és aleatori i només el sap
     * aquest dispositiu: no va lligat a cap compte ni àlies, no es pot llistar i qui el sap el pot esborrar. */
    avisOn: function (id, sub) {
      if (!enabled) return Promise.reject(new Error('sense Firebase'));
      return db.collection('push').doc(id).set({ endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, at: ts() });
    },
    avisOff: function (id) {
      if (!enabled || !id) return Promise.resolve();
      return db.collection('push').doc(id).delete();
    },
    dayStats: function (dayKey) {
      if (!enabled) return Promise.resolve(null);
      return db.collection('stats').doc(dayKey).get().then(function (d) { return d.exists ? d.data() : null; });
    },

    /* Un jugador concret (per als reptes entre amics) */
    player: function (uid) {
      if (!enabled) return Promise.resolve(null);
      return db.collection('players').doc(uid).get().then(function (d) { return d.exists ? withUid(d) : null; });
    },
    scoreOf: function (dayKey, uid) {
      if (!enabled) return Promise.resolve(null);
      return scoresOf(dayKey).doc(uid).get().then(function (d) { return d.exists ? withUid(d) : null; });
    },

    /* Distribució de puntuacions d'un dia, sense descarregar-les: consultes de recompte al servidor
     * (Firestore Lite, carregat només quan cal). Cada recompte costa 1 lectura per cada 1000 jugadors.
     * Torna { n, buckets: [11 recomptes: 0–49 … 450–499, 500], below, ties } */
    distribution: function (dayKey, mine) {
      if (!enabled || !cfg.firebase) return Promise.resolve(null);
      return liteDb().then(function (L) {
        var F = L.F, col = F.collection(L.db, 'days', dayKey, 'scores');
        var count = function () {
          var q = F.query.apply(null, [col].concat(Array.prototype.slice.call(arguments)));
          return F.getCount(q).then(function (s) { return s.data().count; });
        };
        var jobs = [];
        for (var b = 0; b < 10; b++) jobs.push(count(F.where('total', '>=', b * 50), F.where('total', '<', b * 50 + 50)));
        jobs.push(count(F.where('total', '>=', 500)));
        jobs.push(count(F.where('total', '<', mine)));
        jobs.push(count(F.where('total', '==', mine)));
        return Promise.all(jobs).then(function (r) {
          var buckets = r.slice(0, 11);
          return { n: buckets.reduce(function (a, c) { return a + c; }, 0), buckets: buckets, below: r[11], ties: r[12] };
        });
      });
    },

    /* Jugadors del dia per rang de savi (5 recomptes = 5 lectures, sigui quin sigui el nombre de jugadors).
     * ranges: [[min, max], …] */
    rankCounts: function (dayKey, ranges) {
      if (!enabled || !cfg.firebase) return Promise.resolve(null);
      return liteDb().then(function (L) {
        var F = L.F, col = F.collection(L.db, 'days', dayKey, 'scores');
        return Promise.all(ranges.map(function (r) {
          return F.getCount(F.query(col, F.where('total', '>=', r[0]), F.where('total', '<=', r[1]))).then(function (s) { return s.data().count; });
        }));
      });
    },

    /* Lloc d'un jugador que queda fora dels 100 de la llista, amb el de davant i el de darrere.
     * 1 lectura (el seu document) + 1 recompte + 2 consultes petites (1 i ≤3 documents) ≈ 6 lectures.
     * place = 1 + quants han fet més punts (els empatats comparteixen lloc, com a la campana).
     * Torna { me, place, above, below } o null si avui no hi és. */
    myPlace: function (dayKey, uid) {
      if (!enabled || !cfg.firebase || !uid) return Promise.resolve(null);
      return Backend.scoreOf(dayKey, uid).then(function (me) {
        if (!me) return null;
        var col = scoresOf(dayKey);
        var higher = liteDb().then(function (L) {
          var F = L.F;
          return F.getCount(F.query(F.collection(L.db, 'days', dayKey, 'scores'), F.where('total', '>', me.total))).then(function (s) { return s.data().count; });
        });
        var up = col.where('total', '>', me.total).orderBy('total', 'asc').limit(1).get();
        var down = col.where('total', '<=', me.total).orderBy('total', 'desc').limit(3).get();
        return Promise.all([higher, up, down]).then(function (r) {
          var a = r[1].docs[0], b = r[2].docs.filter(function (d) { return d.id !== uid; })[0];
          return { me: me, place: 1 + r[0], above: a ? withUid(a) : null, below: b ? withUid(b) : null };
        });
      });
    },

    /* Rànquing d'un dia (tothom, o només una llista de jugadors) */
    day: function (dayKey, uids) {
      if (!enabled) return Promise.resolve([]);
      if (uids) {
        return Promise.all(uids.map(function (u) { return Backend.scoreOf(dayKey, u).catch(function () { return null; }); }))
          .then(function (l) { return l.filter(Boolean).sort(byRank); });
      }
      // Només els 100 que es mostren (cada document és una lectura de la quota)
      return scoresOf(dayKey).orderBy('total', 'desc').limit(100).get()
        .then(function (q) { return tieGroup(q, 'total', scoresOf(dayKey)); })
        .then(function (l) { return l.map(withUid).sort(byRank).slice(0, 100); });
    },

    /* Rànquing dels últims 7 reptes (suma) */
    week: function (dayKeys, uids) {
      if (!enabled) return Promise.resolve([]);
      return Promise.all(dayKeys.map(function (k) { return Backend.day(k, uids); })).then(function (lists) {
        var acc = {};
        lists.forEach(function (list) {
          list.forEach(function (s) {
            var a = acc[s.uid] || (acc[s.uid] = { uid: s.uid, name: s.name, avatar: s.avatar, total: 0, exact: 0, stars: 0, days: 0 });
            a.total += s.total; a.exact += s.exact || 0; a.stars += starCount(s); a.days++;
          });
        });
        return Object.keys(acc).map(function (k) { return acc[k]; }).sort(byRank);
      });
    },

    /* Setmana i mes d'un repte. La setmana comença el dilluns (el repte de dilluns surt a les 9:00)
     * i el mes, el dia 1: com que el dia del repte ja canvia a les 9:00, els reinicis també. */
    weekOf: function (dayKey) {
      var d = new Date(dayKey + 'T12:00:00Z'), back = (d.getUTCDay() + 6) % 7;
      d.setUTCDate(d.getUTCDate() - back);
      return d.toISOString().slice(0, 10);
    },
    monthOf: function (dayKey) { return dayKey.slice(0, 7); },

    /* Rànquing de la setmana o del mes: la suma ja és al perfil de cada jugador (100 lectures).
     * Cal un índex compost a Firestore: players (wk ↑, wkSum ↓) i (mo ↑, moSum ↓). */
    period: function (kind, key, uids) {
      if (!enabled) return Promise.resolve([]);
      var kf = kind === 'week' ? 'wk' : 'mo', sf = kf + 'Sum', df = kf + 'Days';
      var map = function (x) { return { uid: x.uid, name: x.name, avatar: x.avatar, total: x[sf] || 0, days: x[df] || 0, stars: x[kf + 'Stars'] || 0 }; };
      if (uids) {
        return Promise.all(uids.map(function (u) { return Backend.player(u).catch(function () { return null; }); }))
          .then(function (l) { return l.filter(function (x) { return x && x[kf] === key; }).map(map).sort(byRank); });
      }
      return db.collection('players').where(kf, '==', key).orderBy(sf, 'desc').limit(100).get()
        .then(function (q) { return tieGroup(q, sf, db.collection('players').where(kf, '==', key)); })
        .then(function (l) { return l.map(function (d) { return map(withUid(d)); }).sort(byRank).slice(0, 100); });
    },

    /* Els tres primers d'una setmana o d'un mes ja acabats: els que encara hi tenen la suma (wk/mo)
     * i els que ja l'han passada a pwk/pmo en començar el període nou. Fins a 20 lectures
     * (10 de cada, per poder desempatar el tercer lloc per estrelles). */
    prevPodium: function (kind, key, uids) {
      if (!enabled) return Promise.resolve([]);
      var kf = kind === 'week' ? 'wk' : 'mo';
      var pick = function (x) {
        if (x[kf] === key) return { uid: x.uid, name: x.name, avatar: x.avatar, total: x[kf + 'Sum'] || 0, stars: x[kf + 'Stars'] || 0 };
        if (x['p' + kf] === key) return { uid: x.uid, name: x.name, avatar: x.avatar, total: x['p' + kf + 'Sum'] || 0, stars: x['p' + kf + 'Stars'] || 0 };
        return null;
      };
      var top3 = function (l) { return l.filter(Boolean).sort(byRank).slice(0, 3); };
      if (uids) {
        return Promise.all(uids.map(function (u) { return Backend.player(u).catch(function () { return null; }); }))
          .then(function (l) { return top3(l.map(function (x) { return x && pick(x); })); });
      }
      var q = function (k) { return db.collection('players').where(k, '==', key).orderBy(k + 'Sum', 'desc').limit(10).get(); };
      return Promise.all([q(kf), q('p' + kf)]).then(function (r) {
        var seen = {}, l = [];
        r.forEach(function (snap) { snap.docs.forEach(function (d) { if (!seen[d.id]) { seen[d.id] = 1; l.push(pick(withUid(d))); } }); });
        return top3(l);
      });
    },

    /* Posició final d'un jugador en una setmana o un mes ja acabats: 1 + quants en van fer més.
     * Compta els que encara hi tenen la suma actual (wk/mo) i els que ja l'han passada a pwk/pmo.
     * 2 recomptes ≈ 2 lectures. Amb l'ordre descendent fa servir els mateixos índexs que la llista, més (pwk ↑, pwkSum ↓) i (pmo ↑, pmoSum ↓). */
    finalPlace: function (kind, key, mine) {
      if (!enabled || !cfg.firebase) return Promise.resolve(null);
      var kf = kind === 'week' ? 'wk' : 'mo';
      return liteDb().then(function (L) {
        var F = L.F, col = F.collection(L.db, 'players');
        var c = function (k, sf) { return F.getCount(F.query(col, F.where(k, '==', key), F.where(sf, '>', mine), F.orderBy(sf, 'desc'))).then(function (s) { return s.data().count; }); };
        return Promise.all([c(kf, kf + 'Sum'), c('p' + kf, 'p' + kf + 'Sum')]).then(function (n) { return 1 + n[0] + n[1]; });
      });
    },

    /* Grups: groups/{CODI} → { name, at } i groups/{CODI}/members/{uid} → { at } */
    group: function (code) {
      if (!enabled) return Promise.resolve(null);
      return db.collection('groups').doc(code).get().then(function (d) { return d.exists ? { code: code, name: d.data().name } : null; });
    },
    createGroup: function (code, name) {
      if (!enabled || !user) return Promise.reject(new Error('Cal un àlies o un compte'));
      var ref = db.collection('groups').doc(code), b = db.batch();
      b.set(ref, { name: name, at: ts() });
      b.set(ref.collection('members').doc(user.uid), { at: ts() });
      return b.commit();
    },
    joinGroup: function (code) {
      if (!enabled || !user) return Promise.reject(new Error('Cal un àlies o un compte'));
      var ref = db.collection('groups').doc(code).collection('members').doc(user.uid);
      return ref.get().then(function (d) { return d.exists ? null : ref.set({ at: ts() }); });
    },
    leaveGroup: function (code) {
      if (!enabled || !user) return Promise.reject(new Error('Cal un àlies o un compte'));
      return db.collection('groups').doc(code).collection('members').doc(user.uid).delete();
    },
    groupMembers: function (code) {
      return db.collection('groups').doc(code).collection('members').limit(60).get()
        .then(function (q) { return q.docs.map(function (d) { return d.id; }); });
    },

    /* Rànquing total acumulat */
    total: function (uids) {
      if (!enabled) return Promise.resolve([]);
      var map = function (x) { return { uid: x.uid, name: x.name, avatar: x.avatar, total: x.sum || 0, days: x.days || 0, best: x.best || 0 }; };
      if (uids) {
        return Promise.all(uids.map(function (u) { return Backend.player(u).catch(function () { return null; }); }))
          .then(function (l) { return l.filter(function (x) { return x && x.days; }).map(map).sort(function (a, b) { return b.total - a.total; }); });
      }
      return db.collection('players').orderBy('sum', 'desc').limit(100).get()
        .then(function (q) { return q.docs.map(function (d) { return map(withUid(d)); }); });
    }
  };

  global.Backend = Backend;
})(window);
