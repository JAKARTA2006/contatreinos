
JJ Treinos PWA - Deployment Guide

1. Coloque todos os arquivos do ZIP na pasta /public do seu app.
2. Certifique-se de servir via HTTPS (Vercel, Netlify, GitHub Pages etc).
3. No index.html, inclua:
   <link rel="manifest" href="/manifest.json">
   <script>
       if ('serviceWorker' in navigator) {
           navigator.serviceWorker.register('/sw.js');
       }
   </script>

4. Abra no celular → Menu → "Adicionar à tela inicial".
