import React, { useEffect, useState, useRef } from "react";

// App Jiu-Jitsu — Contador de Treinos com:
// - localStorage (salva treinos / histórico entre sessões)
// - histórico diário / semanal / mensal
// - metas e progressão
// - ícones temáticos de faixa (branca→preta)
// - exportação para PDF (usa html2canvas + jsPDF — precisa adicionar as libs no projeto)
// - registro PWA (service worker + manifest explicados abaixo)

// Observações para integração:
// 1) Para exportar em PDF instale: npm i jspdf html2canvas
// 2) Para PWA crie public/manifest.json e public/sw.js seguindo os trechos no final deste arquivo
// 3) Este arquivo é um componente React (code/react) pronto para projetos Next.js / Vite + React

const STORAGE_KEY = "jj_treinos_v1";

function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10); // YYYY-MM-DD
}

function weekOf(dateISO) {
  const d = new Date(dateISO);
  const start = new Date(d);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday first
  start.setDate(diff);
  return start.toISOString().slice(0, 10);
}

function monthOf(dateISO) {
  return dateISO.slice(0, 7); // YYYY-MM
}

export default function JjTreinosApp() {
  const [state, setState] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {
      console.warn('Erro ao ler localStorage', e);
    }
    return {
      treinosTotal: 0,
      history: {}, // { '2025-11-16': 2, ... }
      goal: 20, // meta padrão
      belt: 'white', // faixa
    };
  });

  const { treinosTotal, history, goal, belt } = state;
  const editorRef = useRef(null);

  useEffect(() => {
    // salvar no localStorage sempre que o state mudar
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Erro ao salvar localStorage', e);
    }
  }, [state]);

  useEffect(() => {
    // atualiza faixa com base na progressão
    const nextBelt = computeBelt(state.treinosTotal);
    if (nextBelt !== state.belt) setState(s => ({ ...s, belt: nextBelt }));
  }, [state.treinosTotal]);

  function computeBelt(total) {
    // Exemplo simples de progressão — ajuste conforme desejar
    if (total >= 500) return 'black';
    if (total >= 250) return 'brown';
    if (total >= 120) return 'purple';
    if (total >= 60) return 'blue';
    if (total >= 20) return 'gray'; // meio-termo (opcional)
    return 'white';
  }

  function addTreino(dateISO = todayISO()) {
    setState(prev => {
      const h = { ...prev.history };
      h[dateISO] = (h[dateISO] || 0) + 1;
      return {
        ...prev,
        treinosTotal: prev.treinosTotal + 1,
        history: h,
      };
    });
  }

  function removeTreino(dateISO = todayISO()) {
    setState(prev => {
      const h = { ...prev.history };
      if (!h[dateISO]) return prev; // nada a remover
      h[dateISO] = Math.max(0, h[dateISO] - 1);
      const newTotal = Math.max(0, prev.treinosTotal - 1);
      return {
        ...prev,
        treinosTotal: newTotal,
        history: h,
      };
    });
  }

  function setGoal(value) {
    setState(prev => ({ ...prev, goal: value }));
  }

  function resetAll() {
    if (!confirm('Resetar todo o histórico e contagem?')) return;
    setState({ treinosTotal: 0, history: {}, goal: 20, belt: 'white' });
  }

  function statsRange() {
    // calcula resumo dia / semana / mês atual
    const today = todayISO();
    const thisWeekStart = weekOf(today);
    const thisMonth = monthOf(today);

    let day = history[today] || 0;
    let week = 0;
    let month = 0;

    for (const d in history) {
      if (!history.hasOwnProperty(d)) continue;
      if (d >= thisWeekStart && d <= today) week += history[d];
      if (d.slice(0, 7) === thisMonth) month += history[d];
    }

    return { day, week, month };
  }

  async function exportPDF() {
    // cria um snapshot do resumo e baixa como PDF
    // requer html2canvas + jsPDF
    try {
      const { jsPDF } = await import('jspdf');
      const html2canvas = (await import('html2canvas')).default;

      const node = editorRef.current;
      if (!node) return alert('Área de export não encontrada');

      const canvas = await html2canvas(node, { scale: 2 });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
      const margin = 40;
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      // ajustar imagem para caber na página
      const imgProps = pdf.getImageProperties(imgData);
      const imgWidth = pageWidth - margin * 2;
      const imgHeight = (imgProps.height * imgWidth) / imgProps.width;

      pdf.addImage(imgData, 'PNG', margin, margin, imgWidth, imgHeight);
      pdf.save(`treinos_${todayISO()}.pdf`);
    } catch (e) {
      console.error(e);
      alert('Erro ao exportar PDF. Certifique-se de ter instalado jspdf e html2canvas.');
    }
  }

  function manualAddFor(dateISO) {
    const qty = parseInt(prompt('Quantos treinos adicionar em ' + dateISO + '?', '1') || '0', 10);
    if (!qty || qty <= 0) return;
    setState(prev => {
      const h = { ...prev.history };
      h[dateISO] = (h[dateISO] || 0) + qty;
      return { ...prev, history: h, treinosTotal: prev.treinosTotal + qty };
    });
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'jj_treinos_backup.json'; a.click();
    URL.revokeObjectURL(url);
  }

  function importJSON(file) {
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const parsed = JSON.parse(e.target.result);
        if (confirm('Substituir estado atual com o backup importado?')) setState(parsed);
      } catch (err) { alert('Arquivo inválido'); }
    };
    reader.readAsText(file);
  }

  // resumo e progressão
  const { day, week, month } = statsRange();
  const progressPercent = Math.min(100, Math.round((treinosTotal / goal) * 100));

  // belt icon mapping simples — aqui usamos emojis, mas você pode trocar por SVGs
  const beltIcons = {
    white: '⚪ Faixa branca',
    gray: '⚫/⚪ Meio',
    blue: '🔵 Faixa azul',
    purple: '🟣 Faixa roxa',
    brown: '🟤 Faixa marrom',
    black: '⚫ Faixa preta',
  };

  // calendar history compact (últimos 14 dias)
  function lastNDays(n = 14) {
    const arr = [];
    for (let i = n - 1; i >= 0; i--) arr.push({ d: todayISO(-i), v: history[todayISO(-i)] || 0 });
    return arr;
  }

  // Register simple service worker for PWA (best placed in public/sw.js)
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then(reg => {
        // opcional: mostrar se registrado
      });
    }
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 to-black text-slate-100 p-4 flex flex-col items-center gap-6">
      <header className="max-w-2xl w-full flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-3">
            <img src="/logo-jj.png" alt="Logo" className="w-10 h-10 rounded-full" />
            🥋 JJ Treinos — Contador
          </h1>
          <p className="text-sm text-slate-400">Salvo localmente — acompanha histórico diário/semana/mês</p>
        </div>
        <div className="text-right">
          <div className="text-sm">Faixa atual</div>
          <div className="font-bold">{beltIcons[belt] || belt}</div>
        </div>
      </header>

      <main className="w-full max-w-2xl grid grid-cols-1 md:grid-cols-3 gap-4">
        <section className="md:col-span-2 bg-slate-800 p-4 rounded-2xl shadow">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm text-slate-400">Total de treinos</div>
              <div className="text-5xl font-bold">{treinosTotal}</div>
              <div className="text-sm text-slate-400">Hoje: {day} • Semana: {week} • Mês: {month}</div>
            </div>

            <div className="flex flex-col gap-2">
              <button className="bg-green-600 px-4 py-2 rounded text-white" onClick={() => addTreino()}>➕ Treinar (hoje)</button>
              <button className="bg-red-600 px-4 py-2 rounded text-white" onClick={() => removeTreino()}>➖ Retirar (hoje)</button>
              <button className="bg-indigo-600 px-4 py-2 rounded text-white" onClick={() => manualAddFor(prompt('Data (YYYY-MM-DD):', todayISO()))}>➕ Manual</button>
            </div>
          </div>

          <div className="mt-4">
            <label className="text-sm text-slate-300">Meta de treinos</label>
            <div className="flex items-center gap-2 mt-2">
              <input type="number" value={goal} onChange={e => setGoal(Number(e.target.value))} className="p-2 rounded text-black" />
              <div className="flex-1 bg-slate-700 rounded h-4 overflow-hidden">
                <div style={{ width: `${progressPercent}%` }} className="h-full bg-emerald-500" />
              </div>
              <div className="w-12 text-right">{progressPercent}%</div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              <button onClick={exportPDF} className="bg-slate-600 px-3 py-2 rounded">Exportar PDF</button>
              <button onClick={exportJSON} className="bg-slate-600 px-3 py-2 rounded">Backup JSON</button>
              <label className="bg-slate-600 px-3 py-2 rounded cursor-pointer">
                Importar
                <input type="file" accept="application/json" style={{ display: 'none' }} onChange={e => importJSON(e.target.files[0])} />
              </label>
            </div>
          </div>

          <div className="mt-6 bg-slate-700 p-3 rounded" ref={editorRef}>
            <h3 className="font-semibold">Histórico (últimos 14 dias)</h3>
            <div className="grid grid-cols-7 gap-2 mt-3">
              {lastNDays(14).map(it => (
                <div key={it.d} className="p-2 bg-slate-800 rounded text-center">
                  <div className="text-xs text-slate-400">{it.d.slice(5)}</div>
                  <div className="text-lg font-bold">{it.v}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <aside className="bg-slate-800 p-4 rounded-2xl shadow flex flex-col gap-4">
          <div>
            <h4 className="font-semibold">Progresso por período</h4>
            <ul className="text-sm text-slate-300 mt-2 space-y-1">
              <li>Hoje: <strong>{day}</strong></li>
              <li>Semana (início {weekOf(todayISO())}): <strong>{week}</strong></li>
              <li>Mês ({monthOf(todayISO())}): <strong>{month}</strong></li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold">Ações</h4>
            <div className="grid gap-2 mt-2">
              <button onClick={() => { navigator.clipboard?.writeText(JSON.stringify(state)); alert('Estado copiado para a área de transferência'); }} className="bg-slate-600 px-3 py-2 rounded">Copiar estado</button>
              <button onClick={resetAll} className="bg-red-700 px-3 py-2 rounded">Resetar tudo</button>
              <a href="#" onClick={e => { e.preventDefault(); alert('Para instalar como PWA: abra este app com HTTPS, então "Adicionar à tela inicial" no navegador (ou usar o botão Instalar se o navegador oferecer).'); }} className="bg-amber-600 px-3 py-2 rounded text-black text-center">Como instalar (PWA)</a>
            </div>
          </div>

          <div>
            <h4 className="font-semibold">Faixas</h4>
            <div className="flex flex-col gap-2 mt-2 text-sm text-slate-300">
              <div>⚪ White — Iniciante</div>
              <div>🔵 Blue — Intermediário</div>
              <div>🟣 Purple — Avançado</div>
              <div>🟤 Brown — Próximo do Black</div>
              <div>⚫ Black — Mestre</div>
            </div>
          </div>
        </aside>
      </main>

      <footer className="max-w-2xl w-full text-center text-sm text-slate-500 mt-4">
        OSS 👊 — App offline-friendly (localStorage). Para transformar em PWA siga as instruções abaixo.
      </footer>

      {/* --- PWA & manifest instructions (not displayed, only for developer) --- */}

      <div style={{ display: 'none' }}>
        {/*
          public/manifest.json (exemplo):
          {
            "name": "JJ Treinos",
            "short_name": "JJTreinos",
            "start_url": ".",
            "display": "standalone",
            "background_color": "#0f1724",
            "theme_color": "#0ea5e9",
            "icons": [
              { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
              { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png" }
            ]
          }

          public/sw.js (exemplo simples — service worker):
          const CACHE_NAME = 'jj-treinos-cache-v1';
          const FILES_TO_CACHE = ['/', '/index.html', '/styles.css', '/favicon.ico'];

          self.addEventListener('install', (evt) => {
            evt.waitUntil(
              caches.open(CACHE_NAME).then((cache) => cache.addAll(FILES_TO_CACHE))
            );
            self.skipWaiting();
          });

          self.addEventListener('activate', (evt) => {
            evt.waitUntil(
              caches.keys().then(keyList => Promise.all(
                keyList.map(key => { if (key !== CACHE_NAME) return caches.delete(key); })
              ))
            );
            self.clients.claim();
          });

          self.addEventListener('fetch', (evt) => {
            if (evt.request.mode !== 'navigate') return;
            evt.respondWith(
              fetch(evt.request).catch(() => caches.match('/index.html'))
            );
          });
        */}
      </div>
    </div>
  );
}
