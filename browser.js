'use strict';

function parseAndCheck(text, name, check) {
  let value;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(name + ' için geçerli bir JSON metni gir.');
  }
  try {
    return check(value);
  } catch (error) {
    if (!error.side) throw error;
    throw new Error(name + (error.path
      ? ' ' + error.path + ' için metin veya nesne gerekli.'
      : ' bir JSON nesnesi olmalı.'));
  }
}

function sourceChecker(source, allowExtra) {
  return parseAndCheck(source, 'Kaynak', value => createChecker(value, { allowExtra }));
}

function checkText(source, target, allowExtra = []) {
  const check = sourceChecker(source, allowExtra);
  return parseAndCheck(target, 'Çeviri', check);
}

function translationCopy(text, file = '', position = 0) {
  // Validate the target independently. Keep the editor's formatting and escapes.
  parseAndCheck(text, 'Çeviri', value => validate(value, 'target'));
  const stem = file.replace(/\.json$/i, '').replace(/[^\p{L}\p{N}\p{M}._-]+/gu, '-')
    .replace(/^[.-]+|[.-]+$/g, '') || 'ceviri';
  const suffix = position ? '-' + position : '';
  return { text: text.replace(/^\uFEFF/, ''), filename: stem + suffix + '-edited.json' };
}

function downloadJson(filename, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function checkTargets(source, targets, allowExtra = []) {
  const check = sourceChecker(source, allowExtra);
  const results = targets.map(({ file, text, error }) => {
    if (error) return { file, error };
    try {
      return { file, issues: parseAndCheck(text, 'Çeviri', check) };
    } catch (err) {
      return { file, error: err.message };
    }
  });
  return { results };
}

function translationDraft({ file = '', text = '', error } = {}) {
  // Textareas normalize newlines, including when a user undoes a change.
  const initial = text.replace(/\r\n?/g, '\n');
  return { file, text: initial, baseline: initial, error };
}

function startPage() {
  const byId = id => document.getElementById(id);
  const sides = ['source', 'target'];
  const pending = new Map();
  const labels = {
    extra: 'Fazladan anahtar', missing: 'Eksik anahtar', blank: 'Boş metin',
    type: 'Tür farkı', placeholder: 'Değişken hatası'
  };
  const summary = byId('summary');
  const list = byId('issues');
  const reportFilters = byId('reportFilters');
  const findingType = byId('findingType');
  for (const [code, label] of Object.entries(labels)) findingType.add(new Option(label, code));
  const batchViews = [];
  const batchFilter = byId('batchFilter');
  const problemsOnly = byId('problemsOnly');
  const visibleCount = byId('visibleCount');
  const download = byId('download');
  const saveTarget = byId('saveTarget');
  const saveStatus = byId('saveStatus');
  const selector = byId('targetIndex');
  const allowed = new Set();
  const exceptions = byId('exceptions');
  const paths = byId('allowedPaths');
  let batch = [];
  let single = translationDraft();
  const unsaved = new Set();
  let report;

  function warnOnLeave(event) {
    event.preventDefault();
  }

  function updateDraft(item) {
    // Use object identity: multiple files in one selection can share a name.
    if (item.text === item.baseline) unsaved.delete(item);
    else unsaved.add(item);
    if (unsaved.size) window.addEventListener('beforeunload', warnOnLeave);
    else window.removeEventListener('beforeunload', warnOnLeave);
    if (batch.length) {
      const index = selector.selectedIndex;
      selector.options[index].text = (index + 1) + '. ' + item.file +
        (unsaved.has(item) ? ' •' : '');
    }
    showTargetName(item);
  }

  function showTargetName(item) {
    const normal = batch.length ? 'Karşılaştırma tüm seçili dosyaları kapsar.' : item.file;
    byId('targetName').textContent = item.error ||
      (unsaved.has(item) ? 'İndirilmemiş değişiklikler var.' : normal);
  }

  function mayDiscard(action) {
    return !unsaved.size || confirm(unsaved.size +
      ' çeviride indirilmemiş değişiklik var. ' + action);
  }

  function refreshSave() {
    saveTarget.disabled = pending.has('target') || !byId('target').value.trim();
    saveStatus.textContent = '';
  }

  function reset(message) {
    refreshSave();
    report = null;
    batchViews.length = 0;
    reportFilters.hidden = true;
    download.hidden = true;
    batchFilter.hidden = true;
    visibleCount.textContent = '';
    list.replaceChildren();
    const ready = byId('source').value.trim() && (batch.length || byId('target').value.trim());
    byId('run').disabled = !ready || pending.size > 0;
    summary.dataset.state = message ? 'error' : '';
    summary.textContent = message || (pending.size ? 'Dosya okunuyor…' :
      ready ? 'Karşılaştırmaya hazır' : 'Kontrol için iki metin gerekli');
  }

  function renderExceptions() {
    exceptions.hidden = !allowed.size;
    paths.replaceChildren();
    for (const path of allowed) {
      const remove = document.createElement('button');
      remove.textContent = path + ' ×';
      remove.setAttribute('aria-label', 'İzni kaldır ' + path);
      remove.onclick = () => {
        allowed.delete(path);
        renderExceptions();
        // An edit invalidates the report until the next explicit comparison.
        if (report) showResults();
        (paths.firstElementChild || byId('run')).focus();
      };
      paths.append(remove);
    }
  }

  function clearExceptions() {
    allowed.clear();
    renderExceptions();
  }

  function editorLink(index, text) {
    const target = batch[index];
    const link = document.createElement('a');
    link.href = '#target';
    link.textContent = text;
    link.setAttribute('aria-label', text + ' · ' + (index + 1) + '. ' + target.file +
      ' dosyasını düzenle');
    link.onclick = event => {
      event.preventDefault();
      // A file name can occur more than once. Only navigate within this selection.
      if (!report || batch[index] !== target) return;
      if (selector.selectedIndex !== index) {
        selector.selectedIndex = index;
        showTarget();
      }
      const editor = byId('target');
      editor.focus({ preventScroll: true });
      editor.scrollIntoView({ block: 'center' });
    };
    return link;
  }

  function addCopyAction(row, issue, index) {
    const file = index === undefined ? single.file : batch[index].file;
    const position = index === undefined ? undefined : index + 1;
    const button = document.createElement('button');
    button.className = 'copy-finding';
    const context = [position, file, issue.path].filter(Boolean).join(' · ');
    function label(text) {
      button.textContent = text;
      button.setAttribute('aria-label', text + ' · ' + context);
    }
    label('Kopyala');
    button.onblur = () => label('Kopyala');
    let manual;
    button.onclick = async () => {
      // Only include diagnostic metadata, never the input texts or other findings.
      const { code, path, expected, actual } = issue;
      const text = JSON.stringify({ file: file || undefined, position, code, path, expected, actual }, null, 2);
      try {
        await navigator.clipboard.writeText(text);
        if (manual) manual.hidden = true;
        label('Kopyalandı');
      } catch {
        if (!manual) {
          manual = document.createElement('textarea');
          manual.readOnly = true;
          manual.className = 'manual-copy';
          manual.setAttribute('aria-label', 'Seçili bulguyu Ctrl+C veya ⌘C ile kopyala');
          row.append(manual);
        }
        manual.hidden = false;
        manual.value = text;
        manual.focus();
        manual.select();
      }
    };
    row.append(button);
  }

  function renderIssues(container, issues, index) {
    for (const issue of issues) {
      const row = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = labels[issue.code];
      const path = document.createElement('code');
      if (index === undefined) path.textContent = issue.path;
      else path.append(editorLink(index, issue.path));
      row.append(label, path);
      if (issue.code === 'extra') {
        const allow = document.createElement('button');
        const action = batch.length ? 'Tümünde izin ver' : 'İzin ver';
        allow.textContent = action;
        allow.setAttribute('aria-label', action + ' ' + issue.path);
        allow.onclick = () => {
          allowed.add(issue.path);
          renderExceptions();
          showResults();
          paths.lastElementChild.focus();
        };
        row.append(allow);
      }
      if (issue.code === 'placeholder') {
        const detail = document.createElement('code');
        detail.textContent = 'Beklenen ' + (issue.expected.join(', ') || '∅') +
          ' · Bulunan ' + (issue.actual.join(', ') || '∅');
        row.append(detail);
      }
      addCopyAction(row, issue, index);
      container.append(row);
    }
  }

  function filterIssues(items, issues, code) {
    let matches = 0;
    for (const [i, issue] of issues.entries()) {
      const show = !code || issue.code === code;
      items.children[i].hidden = !show;
      if (show) matches++;
    }
    return matches;
  }

  function findingCount(matches, total) {
    return matches ? matches + ' / ' + total + ' bulgu' : 'Bu türle eşleşen bulgu yok.';
  }

  function filterReport() {
    if (!report) return;
    const code = findingType.value;
    if (report.issues) {
      const matches = filterIssues(list, report.issues, code);
      visibleCount.textContent = code ? findingCount(matches, report.issues.length) : '';
      return;
    }
    // Change only visibility and counts. Preserve file positions, open details and exports.
    problemsOnly.disabled = Boolean(code);
    let visible = 0;
    let matches = 0;
    let total = 0;
    for (const [index, result] of report.results.entries()) {
      const { row, heading, items } = batchViews[index];
      const count = result.issues?.length || 0;
      const shown = count ? filterIssues(items, result.issues, code) : 0;
      if (count) {
        heading.textContent = (index + 1) + '. ' + result.file + ' · ' +
          (code ? shown + ' / ' : '') + count + ' sorun';
      }
      row.hidden = Boolean((code || problemsOnly.checked) && !result.error && !shown);
      if (!row.hidden) visible++;
      matches += shown;
      total += count;
    }
    const files = 'Gösterilen ' + visible + ' / ' + report.results.length + ' dosya';
    visibleCount.textContent = code ? files + ' · ' + findingCount(matches, total)
      : visible ? files : 'Sorunlu dosya yok.';
  }
  problemsOnly.onchange = findingType.onchange = filterReport;

  function renderBatch(results) {
    let total = 0;
    let failed = 0;
    for (const [index, result] of results.entries()) {
      const row = document.createElement('li');
      row.className = 'file-result';
      const count = result.issues?.length || 0;
      total += count;
      if (result.error) failed++;
      const heading = document.createElement(count ? 'summary' : 'div');
      heading.dataset.state = result.error ? 'error' : count ? 'warnings' : 'success';
      const items = count ? document.createElement('ul') : null;
      if (count) {
        const details = document.createElement('details');
        renderIssues(items, result.issues, index);
        details.open = true;
        details.append(heading, items);
        row.append(details);
      } else {
        heading.textContent = (index + 1) + '. ' + result.file + ' · ' + (result.error || 'Sorun yok');
        if (result.error) heading.append(' · ', editorLink(index, 'Çeviriyi düzenle'));
        row.append(heading);
      }
      batchViews.push({ row, heading, items });
      list.append(row);
    }
    summary.dataset.state = failed ? 'error' : total ? 'warnings' : 'success';
    summary.textContent = results.length + ' dosya · ' + total + ' sorun' +
      (failed ? ' · ' + failed + ' dosya kontrol edilemedi' : '');
    batchFilter.hidden = false;
  }

  function showResults() {
    reset();
    try {
      const source = byId('source').value;
      const allowExtra = [...allowed];
      if (batch.length) {
        report = checkTargets(source, batch, allowExtra);
        renderBatch(report.results);
      } else {
        const issues = checkText(source, byId('target').value, allowExtra);
        report = { issues };
        summary.dataset.state = issues.length ? 'warnings' : 'success';
        summary.textContent = issues.length ? issues.length + ' sorun bulundu' : 'Yapısal sorun bulunmadı';
        renderIssues(list, issues);
      }
      if (allowExtra.length) report.allowExtra = allowExtra;
      reportFilters.hidden = false;
      filterReport();
      download.hidden = false;
    } catch (error) {
      reset(error.message);
    }
  }

  function clearBatch() {
    batch = [];
    findingType.value = '';
    problemsOnly.checked = false;
    single = translationDraft();
    unsaved.clear();
    window.removeEventListener('beforeunload', warnOnLeave);
    selector.replaceChildren();
    selector.hidden = true;
  }

  function showTarget() {
    const item = batch[selector.selectedIndex];
    byId('target').value = item.text || '';
    showTargetName(item);
    refreshSave();
  }
  selector.onchange = showTarget;

  for (const id of sides) {
    const editor = byId(id);
    const picker = byId(id + 'File');
    const name = byId(id + 'Name');
    editor.oninput = () => {
      pending.delete(id);
      if (id === 'target') {
        const item = batch.length ? batch[selector.selectedIndex] : single;
        item.text = editor.value;
        delete item.error;
        updateDraft(item);
      } else {
        name.textContent = editor.value ? 'Düzenlenen metin' : '';
      }
      reset();
    };
    picker.onchange = async () => {
      const files = Array.from(picker.files);
      if (!files.length) return;
      picker.value = '';
      if (id === 'target' && !mayDiscard('Mevcut çeviriler yeni seçimle değiştirilsin mi?')) return;
      clearExceptions();
      if (id === 'target') clearBatch();
      pending.set(id, files);
      editor.value = '';
      name.textContent = files.length === 1 ? files[0].name : files.length + ' dosya okunuyor…';
      reset();
      const loaded = [];
      for (const file of files) {
        try {
          loaded.push({ file: file.name, text: await file.text() });
        } catch {
          loaded.push({ file: file.name, error: 'Dosya okunamadı.' });
        }
        // A newer selection, edit or reset takes precedence over this read.
        if (pending.get(id) !== files) return;
      }
      pending.delete(id);
      if (id === 'target' && loaded.length > 1) {
        batch = loaded.map(translationDraft);
        for (const [index, item] of batch.entries()) {
          selector.add(new Option((index + 1) + '. ' + item.file, String(index)));
        }
        selector.hidden = false;
        showTarget();
        reset();
      } else {
        const item = loaded[0];
        if (id === 'target' && !item.error) single = translationDraft(item);
        editor.value = item.text || '';
        reset(item.error || (editor.value.trim() ? '' : item.file + ' boş.'));
      }
    };
  }

  byId('clear').onclick = () => {
    if (!mayDiscard('Tüm metinler temizlensin mi?')) return;
    pending.clear();
    clearExceptions();
    clearBatch();
    for (const id of sides) {
      byId(id).value = '';
      byId(id + 'Name').textContent = '';
    }
    reset();
    byId('source').focus();
  };
  byId('sample').onclick = () => {
    const action = 'Mevcut metinler örneklerle değiştirilsin mi?';
    if (unsaved.size) {
      if (!mayDiscard(action)) return;
    } else if ((batch.length || sides.some(id => byId(id).value || pending.has(id))) &&
        !confirm(action)) return;
    pending.clear();
    clearExceptions();
    clearBatch();
    const source = { cart: { items: '{{count}} items', pay: 'Pay now' }, menu: 'Menu' };
    const target = { cart: { items: '{{adet}} ürün', pay: '' }, old: 'Eski' };
    byId('source').value = JSON.stringify(source, null, 2);
    byId('target').value = JSON.stringify(target, null, 2);
    single = translationDraft({ text: byId('target').value });
    for (const id of sides) byId(id + 'Name').textContent = 'Örnek metin';
    showResults();
  };
  byId('run').onclick = showResults;
  download.onclick = () => {
    if (report) downloadJson('dilkontrol.json', JSON.stringify(report, null, 2));
  };
  saveTarget.onclick = () => {
    if (saveTarget.disabled) return;
    const index = selector.selectedIndex;
    const item = batch.length ? batch[index] : single;
    if (!item) return;
    try {
      const copy = translationCopy(byId('target').value, item.file, batch.length ? index + 1 : 0);
      downloadJson(copy.filename, copy.text);
      item.baseline = item.text;
      updateDraft(item);
      saveStatus.dataset.state = 'success';
      saveStatus.textContent = copy.filename + ' için indirme başlatıldı.';
    } catch (error) {
      saveStatus.dataset.state = 'error';
      saveStatus.textContent = error.message;
    }
  };
  reset();
}

if (typeof document !== 'undefined') startPage();
