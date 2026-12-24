'use strict';

function checkText(source, target) {
  function parse(text, name) {
    try {
      return JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error(name + ' için geçerli bir JSON metni gir.');
    }
  }
  try {
    const check = createChecker(parse(source, 'Kaynak'));
    return check(parse(target, 'Çeviri'));
  } catch (error) {
    if (!error.side) throw error;
    const label = error.side === 'source' ? 'Kaynak' : 'Çeviri';
    throw new Error(label + (error.path
      ? ' ' + error.path + ' için metin veya nesne gerekli.'
      : ' bir JSON nesnesi olmalı.'));
  }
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
  const download = byId('download');
  let report;

  function reset(message) {
    report = null;
    download.hidden = true;
    list.replaceChildren();
    const ready = sides.every(id => byId(id).value.trim());
    byId('run').disabled = !ready || pending.size > 0;
    summary.dataset.state = message ? 'error' : '';
    summary.textContent = message || (pending.size ? 'Dosya okunuyor…' :
      ready ? 'Karşılaştırmaya hazır' : 'Kontrol için iki metin gerekli');
  }

  function showResults() {
    reset();
    try {
      const issues = checkText(byId('source').value, byId('target').value);
      report = { issues };
      download.hidden = false;
      summary.dataset.state = issues.length ? 'warnings' : 'success';
      summary.textContent = issues.length ? issues.length + ' sorun bulundu' : 'Yapısal sorun bulunmadı';
      for (const issue of issues) {
        const row = document.createElement('li');
        const label = document.createElement('span');
        label.textContent = labels[issue.code];
        const path = document.createElement('code');
        path.textContent = issue.path;
        row.append(label, path);
        if (issue.code === 'placeholder') {
          const detail = document.createElement('code');
          detail.textContent = 'Beklenen ' + (issue.expected.join(', ') || '∅') +
            ' · Bulunan ' + (issue.actual.join(', ') || '∅');
          row.append(detail);
        }
        list.append(row);
      }
    } catch (error) {
      reset(error.message);
    }
  }

  for (const id of sides) {
    const editor = byId(id);
    const picker = byId(id + 'File');
    const name = byId(id + 'Name');
    editor.oninput = () => {
      pending.delete(id);
      name.textContent = editor.value ? 'Düzenlenen metin' : '';
      reset();
    };
    picker.onchange = async () => {
      const file = picker.files[0];
      if (!file) return;
      picker.value = '';
      pending.set(id, file);
      editor.value = '';
      name.textContent = file.name;
      reset();
      try {
        const content = await file.text();
        // A newer selection, edit or reset takes precedence over this read.
        if (pending.get(id) !== file) return;
        pending.delete(id);
        editor.value = content;
        reset(content.trim() ? '' : file.name + ' boş.');
      } catch {
        if (pending.get(id) !== file) return;
        pending.delete(id);
        reset(file.name + ' okunamadı.');
      }
    };
  }

  byId('clear').onclick = () => {
    pending.clear();
    for (const id of sides) {
      byId(id).value = '';
      byId(id + 'Name').textContent = '';
    }
    reset();
    byId('source').focus();
  };
  byId('sample').onclick = () => {
    if (sides.some(id => byId(id).value || pending.has(id)) &&
        !confirm('Mevcut metinler örneklerle değiştirilsin mi?')) return;
    pending.clear();
    const source = { cart: { items: '{{count}} items', pay: 'Pay now' }, menu: 'Menu' };
    const target = { cart: { items: '{{adet}} ürün', pay: '' }, old: 'Eski' };
    byId('source').value = JSON.stringify(source, null, 2);
    byId('target').value = JSON.stringify(target, null, 2);
    for (const id of sides) byId(id + 'Name').textContent = 'Örnek metin';
    showResults();
  };
  byId('run').onclick = showResults;
  download.onclick = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'dilkontrol.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  reset();
}

if (typeof document !== 'undefined') startPage();
