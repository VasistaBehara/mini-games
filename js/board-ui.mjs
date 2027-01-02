export function moveButton(key, text, label, enabled, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.dataset.moveKey = key;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-disabled', String(!enabled));
    button.onclick = () => { if (enabled) handler(); };
    return button;
}

export function grid(className, columns) {
    const element = document.createElement('div');
    element.className = className;
    element.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
    return element;
}

export function replaceBoard(container, board) {
    const focused = container.contains(document.activeElement) && document.activeElement.dataset.moveKey;
    container.replaceChildren(board);
    if (focused) {
        const button = [...container.querySelectorAll('button')].find(item => item.dataset.moveKey === focused);
        const next = button ?? container.querySelector('button[aria-disabled="false"]');
        next?.focus({ preventScroll: true });
    }
}
