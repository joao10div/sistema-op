// script.js — versão reformulada com funcionalidades extras (API de imagens, tema, contexto, favoritos...)

const API_LIST_URL = 'https://picsum.photos/v2/list?page=1&limit=12';
let desktop, taskbar, windowTemplate, startMenuTemplate, runningAppsContainer, currentTimeSpan;
let startButton, messageBox, messageText, closeMessageBoxBtn, notificationArea;
let startMenu = null;
let zIndexCounter = 100;
let openWindows = [];
let appData = {
    notepad: { content: localStorage.getItem('notepadContent') || 'Bem-vindo ao Bloco de Notas!', windowId: null },
    images: [], // lista obtida da API
    pinned: JSON.parse(localStorage.getItem('pinnedImages') || '[]')
};
let currentWallpaper = localStorage.getItem('currentWallpaper') || null;
let theme = localStorage.getItem('uiTheme') || 'red-black';

// --- Helpers UI ---
function $(id) { return document.getElementById(id); }

function showMessage(msg) {
    if (!messageBox) return;
    messageText.textContent = msg;
    messageBox.style.display = 'flex';
}
function hideMessage() { if (messageBox) messageBox.style.display = 'none'; }
function notify(msg, timeout = 3500) {
    if (!notificationArea) return;
    const n = document.createElement('div');
    n.className = 'notification';
    n.textContent = msg;
    notificationArea.appendChild(n);
    setTimeout(() => n.classList.add('show'), 50);
    setTimeout(() => n.classList.remove('show'), timeout - 300);
    setTimeout(() => n.remove(), timeout);
}

// --- Clock ---
function updateCurrentTime() {
    if (!currentTimeSpan) return;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2,'0');
    const mm = String(now.getMinutes()).padStart(2,'0');
    const ss = String(now.getSeconds()).padStart(2,'0');
    currentTimeSpan.textContent = `${hh}:${mm}:${ss}`;
}

// --- Window system (reuse template) ---
function createWindow(id, title, type, html) {
    if (!windowTemplate || !desktop) return null;
    const clone = windowTemplate.content.cloneNode(true).firstElementChild;
    clone.id = id;
    clone.dataset.type = type || '';
    clone.querySelector('.window-title').textContent = title || 'Janela';
    clone.querySelector('.window-content').innerHTML = html || '';
    clone.style.left = `${50 + Math.random()*200}px`;
    clone.style.top = `${50 + Math.random()*120}px`;
    clone.style.zIndex = ++zIndexCounter;
    desktop.appendChild(clone);
    openWindows.push(clone);

    // controls
    const closeBtn = clone.querySelector('.close-btn');
    const minBtn = clone.querySelector('.minimize-btn');
    const maxBtn = clone.querySelector('.maximize-btn');
    closeBtn?.addEventListener('click', () => closeWindow(clone));
    minBtn?.addEventListener('click', () => minimizeWindow(clone));
    maxBtn?.addEventListener('click', () => maximizeWindow(clone));
    clone.querySelector('.window-title-bar')?.addEventListener('mousedown', () => bringWindowToFront(clone));

    addAppToTaskbar(id, title);
    return clone;
}
function bringWindowToFront(win) {
    if (!win) return;
    win.style.zIndex = ++zIndexCounter;
    // ativa ícone
    runningAppsContainer?.querySelectorAll('.running-app-icon').forEach(i => i.classList.remove('active'));
    const icon = runningAppsContainer?.querySelector(`[data-window-id="${win.id}"]`);
    if (icon) icon.classList.add('active');
}
function closeWindow(win) {
    if (!win) return;
    try { desktop.removeChild(win); } catch (e) {}
    openWindows = openWindows.filter(w => w !== win);
    removeAppFromTaskbar(win.id);
    if (win.dataset.type === 'notepad') appData.notepad.windowId = null;
}
function minimizeWindow(win) { if (!win) return; win.style.display = 'none'; }
function maximizeWindow(win) {
    if (!win) return;
    if (win.classList.contains('maximized')) {
        win.classList.remove('maximized');
        win.style.width = '';
        win.style.height = '';
    } else {
        win.classList.add('maximized');
        win.style.width = '100%';
        win.style.height = 'calc(100% - 48px)';
        win.style.left = '0';
        win.style.top = '0';
    }
    bringWindowToFront(win);
}
function addAppToTaskbar(windowId, title) {
    if (!runningAppsContainer) return;
    // remove existente
    const existing = runningAppsContainer.querySelector(`[data-window-id="${windowId}"]`);
    if (existing) existing.remove();
    const div = document.createElement('div');
    div.className = 'running-app-icon active';
    div.dataset.windowId = windowId;
    div.innerHTML = `<span class="app-dot"></span><span class="app-title">${title}</span>`;
    runningAppsContainer.appendChild(div);
    div.addEventListener('click', (e) => {
        e.stopPropagation();
        const win = document.getElementById(windowId);
        if (!win) return;
        if (win.style.display === 'none') { win.style.display = 'flex'; bringWindowToFront(win); }
        else { minimizeWindow(win); }
    });
}
function removeAppFromTaskbar(windowId) {
    const el = runningAppsContainer.querySelector(`[data-window-id="${windowId}"]`);
    if (el) el.remove();
}

// --- Notepad & Folder ---
function openNotepad() {
    if (appData.notepad.windowId && document.getElementById(appData.notepad.windowId)) {
        const ex = document.getElementById(appData.notepad.windowId);
        ex.style.display = 'flex';
        bringWindowToFront(ex);
        return;
    }
    const id = `notepad-${Date.now()}`;
    const html = `<div class="notepad-toolbar">
                    <button id="save-note">Salvar</button>
                  </div>
                  <textarea class="notepad-textarea">${appData.notepad.content}</textarea>`;
    const win = createWindow(id, 'Bloco de Notas', 'notepad', html);
    appData.notepad.windowId = id;
    const ta = win.querySelector('.notepad-textarea');
    ta?.addEventListener('input', (e)=> appData.notepad.content = e.target.value);
    win.querySelector('#save-note')?.addEventListener('click', ()=> {
        localStorage.setItem('notepadContent', appData.notepad.content);
        notify('Anotações salvas');
    });
}

// --- Images API / Desktop icons ---
async function fetchImages(page = 1, limit = 12) {
    try {
        const res = await fetch(`https://picsum.photos/v2/list?page=${page}&limit=${limit}`);
        const data = await res.json();
        // normalize: small thumb + download url
        appData.images = appData.images.concat(data.map(i => ({ id: i.id, author: i.author, url: i.download_url, thumb: `https://picsum.photos/id/${i.id}/200/140` })));
        renderImagesInStartMenu();
        if (!currentWallpaper) setWallpaperFrom(appData.images[0]?.thumb);
    } catch (e) {
        console.error('Erro ao buscar imagens', e);
        notify('Erro ao carregar imagens da API');
    }
}

function renderImagesInStartMenu() {
    const list = $('images-list');
    if (!list) return;
    list.innerHTML = '';
    appData.images.slice(0,12).forEach(img => {
        const item = document.createElement('div');
        item.className = 'image-item';
        item.innerHTML = `
            <img src="${img.thumb}" alt="${img.author}" loading="lazy" />
            <div class="image-controls">
                <button class="pin-btn" data-id="${img.id}">📌</button>
                <button class="wall-btn" data-url="${img.thumb}">🖼️</button>
                <button class="dl-btn" data-url="${img.url}">⬇</button>
            </div>
            <div class="image-author">${escapeHtml(img.author)}</div>
        `;
        list.appendChild(item);

        item.querySelector('.pin-btn')?.addEventListener('click', () => togglePin(img));
        item.querySelector('.wall-btn')?.addEventListener('click', () => setWallpaperFrom(img.thumb));
        item.querySelector('.dl-btn')?.addEventListener('click', () => downloadImage(img.url));
    });
    renderPinned(); // atualiza painel fixados
}

function setWallpaperFrom(url) {
    currentWallpaper = url;
    localStorage.setItem('currentWallpaper', currentWallpaper);
    document.documentElement.style.setProperty('--wallpaper-url', `url("${url}")`);
    notify('Papel de parede atualizado');
}

function shuffleWallpaper() {
    if (!appData.images.length) return notify('Nenhuma imagem disponível');
    const idx = Math.floor(Math.random() * appData.images.length);
    setWallpaperFrom(appData.images[idx].thumb);
}

function downloadImage(url) {
    const a = document.createElement('a');
    a.href = url;
    a.download = 'image.jpg';
    document.body.appendChild(a);
    a.click();
    a.remove();
    notify('Download iniciado');
}

// --- Pinned (fixados) ---
function togglePin(img) {
    const exists = appData.pinned.find(p => p.id === img.id);
    if (exists) {
        appData.pinned = appData.pinned.filter(p => p.id !== img.id);
        notify('Removido dos fixados');
    } else {
        appData.pinned.push(img);
        notify('Fixado nos apps');
    }
    localStorage.setItem('pinnedImages', JSON.stringify(appData.pinned));
    renderPinned();
}

function renderPinned() {
    const grid = $('app-grid');
    if (!grid) return;
    grid.innerHTML = '';
    appData.pinned.forEach(img => {
        const el = document.createElement('div');
        el.className = 'app-item';
        el.innerHTML = `<img src="${img.thumb}" alt="${img.author}" /><span>${shortText(img.author, 14)}</span><button class="unpin" data-id="${img.id}">✖</button>`;
        grid.appendChild(el);
        el.querySelector('img')?.addEventListener('click', () => setWallpaperFrom(img.thumb));
        el.querySelector('.unpin')?.addEventListener('click', () => { togglePin(img); });
    });
}

// --- Desktop icons (mostra primeiras imagens como ícones) ---
function renderDesktopIcons() {
    desktop.innerHTML = '';
    const imgs = appData.images.slice(0, 9);
    imgs.forEach((img, idx) => {
        const icon = document.createElement('div');
        icon.className = 'desktop-icon';
        icon.draggable = true;
        icon.dataset.id = img.id;
        icon.innerHTML = `<img src="${img.thumb}" alt="${img.author}" /><span>${shortText(img.author, 12)}</span>`;
        desktop.appendChild(icon);

        // eventos
        icon.addEventListener('dblclick', () => {
            openImageViewer(img);
        });
        icon.addEventListener('dragstart', (e) => {
            e.dataTransfer.setData('text/plain', img.id);
        });
    });

    // also add a default Notepad and Folder icons
    const notepad = document.createElement('div');
    notepad.className = 'desktop-icon special';
    notepad.innerHTML = `<img src="https://placehold.co/80x80/000000/FF0000?text=N" alt="Notepad"><span>Bloco de Notas</span>`;
    notepad.addEventListener('dblclick', openNotepad);
    desktop.appendChild(notepad);

    const folder = document.createElement('div');
    folder.className = 'desktop-icon special';
    folder.innerHTML = `<img src="https://placehold.co/80x80/000000/FF0000?text=F" alt="Meus Docs"><span>Meus Documentos</span>`;
    folder.addEventListener('dblclick', openFolder);
    desktop.appendChild(folder);
}

// --- Image viewer window ---
function openImageViewer(img) {
    const id = `img-${img.id}-${Date.now()}`;
    const html = `<div class="image-viewer">
                    <img src="${img.url}" alt="${img.author}" />
                    <div class="viewer-controls">
                        <button id="pin-image">📌 Fixar</button>
                        <button id="download-image">⬇ Download</button>
                    </div>
                  </div>`;
    const win = createWindow(id, `Imagem — ${img.author}`, 'image', html);
    win.querySelector('#pin-image')?.addEventListener('click', () => { togglePin(img); });
    win.querySelector('#download-image')?.addEventListener('click', () => { downloadImage(img.url); });
}

// --- Simple folder (lista imagens) ---
function openFolder() {
    const id = `folder-${Date.now()}`;
    let list = '<div class="folder-list">';
    appData.images.slice(0,30).forEach(i => {
        list += `<div class="folder-row"><img src="${i.thumb}" alt="${i.author}"><div class="meta"><b>${escapeHtml(i.author)}</b><div>ID: ${i.id}</div></div><div class="row-actions"><button class="set-wall" data-url="${i.thumb}">Papel</button><button class="dl" data-url="${i.url}">DL</button></div></div>`;
    });
    list += '</div>';
    const win = createWindow(id, 'Meus Documentos', 'folder', list);
    win.querySelectorAll('.set-wall').forEach(b => b.addEventListener('click', e => setWallpaperFrom(e.target.dataset.url)));
    win.querySelectorAll('.dl').forEach(b => b.addEventListener('click', e => downloadImage(e.target.dataset.url)));
}

// --- Start menu toggle & search ---
function toggleStartMenu(e) {
    if (e) e.stopPropagation();
    if (!startMenu) {
        startMenu = startMenuTemplate.content.cloneNode(true).firstElementChild;
        startMenu.style.display = 'block';
        taskbar.appendChild(startMenu);

        // wire search
        const input = startMenu.querySelector('#start-search-input');
        input?.addEventListener('input', (ev) => {
            const q = ev.target.value.toLowerCase();
            // filtra imagens e fixados
            const filtered = appData.images.filter(i => i.author.toLowerCase().includes(q));
            // render simples: trocando images-list
            const imagesList = startMenu.querySelector('#images-list');
            imagesList.innerHTML = '';
            filtered.slice(0,12).forEach(img => {
                const it = document.createElement('div');
                it.className = 'image-item';
                it.innerHTML = `<img src="${img.thumb}" alt="${img.author}"/><div class="image-author">${escapeHtml(img.author)}</div>`;
                imagesList.appendChild(it);
                it.addEventListener('click', () => openImageViewer(img));
            });
        });

        // load more & shuffle
        startMenu.querySelector('#load-more-images')?.addEventListener('click', () => fetchImages(Math.floor(Math.random()*10)+1));
        startMenu.querySelector('#shuffle-wallpaper')?.addEventListener('click', () => shuffleWallpaper());

        // power & theme
        startMenu.querySelector('#logout-btn')?.addEventListener('click', () => showMessage('Sistema encerrado (simulado)'));
        startMenu.querySelector('#theme-toggle')?.addEventListener('click', toggleTheme);

        renderPinned(); // show pinned on open
    } else {
        startMenu.style.display = startMenu.style.display === 'none' ? 'block' : 'none';
    }
}

// --- Theme ---
function applyTheme(t = 'red-black') {
    theme = t;
    localStorage.setItem('uiTheme', theme);
    document.documentElement.dataset.theme = theme; // CSS will target [data-theme="red-black"]
}
function toggleTheme() {
    applyTheme(theme === 'red-black' ? 'light' : 'red-black');
    notify('Tema alterado');
}

// --- Context menu on desktop ---
function setupDesktopContext() {
    const ctx = $('desktop-context');
    if (!ctx) return;
    desktop.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        ctx.style.display = 'block';
        ctx.style.left = `${e.clientX}px`;
        ctx.style.top = `${e.clientY}px`;
    });
    document.addEventListener('click', () => ctx.style.display = 'none');
    $('ctx-refresh')?.addEventListener('click', () => { appData.images = []; fetchImages(); notify('Atualizando imagens...'); });
    $('ctx-wallpaper')?.addEventListener('click', () => shuffleWallpaper());
    $('ctx-theme')?.addEventListener('click', () => toggleTheme());
}

// --- Utilities ---
function shortText(s, l=10) { return s.length > l ? s.slice(0,l-1)+'…' : s; }
function escapeHtml(s) { return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

// --- Init ---
async function initializeOS() {
    desktop = $('desktop');
    taskbar = $('taskbar');
    windowTemplate = $('window-template');
    startMenuTemplate = $('start-menu-template');
    runningAppsContainer = $('running-apps-container');
    currentTimeSpan = $('current-time');
    startButton = $('start-button');
    messageBox = $('message-box');
    messageText = $('message-text');
    closeMessageBoxBtn = $('close-message-btn');
    notificationArea = $('notification-area');

    if (!desktop || !taskbar) {
        alert('Elementos essenciais não encontrados');
        return;
    }

    // eventos
    startButton.addEventListener('click', (e) => { e.stopPropagation(); toggleStartMenu(e); });
    closeMessageBoxBtn?.addEventListener('click', hideMessage);

    // clock
    setInterval(updateCurrentTime, 1000);
    updateCurrentTime();

    // apply saved theme & wallpaper
    applyTheme(theme);
    if (currentWallpaper) document.documentElement.style.setProperty('--wallpaper-url', `url("${currentWallpaper}")`);

    // desktop context
    setupDesktopContext();

    // fetch images and render
    await fetchImages(1, 12);
    renderDesktopIcons();

    // quick helpers
    document.addEventListener('click', (e)=> {
        // click fora do start fecha
        if (startMenu && !startMenu.contains(e.target) && e.target !== startButton) {
            startMenu.style.display = 'none';
        }
    });

    // keyboard: tecla Windows (meta) abre start
    document.addEventListener('keydown', (e) => { if (e.key === 'Meta') toggleStartMenu(); });

    // add sample notification
    setTimeout(()=> notify('Bem-vindo — Tema Vermelho/Preto ativado!'), 800);
}

initializeOS();
