for (const quote of document.querySelectorAll('blockquote')) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '复制示例';
  button.setAttribute('aria-live','polite');
  button.onclick = async () => {
    const text = quote.querySelector('p');
    try {
      await navigator.clipboard.writeText(text.innerText);
      button.textContent = '已复制';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(text);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = '已选中，请手动复制';
    }
    setTimeout(() => { button.textContent = '复制示例'; }, 2500);
  };
  quote.append(button);
}
const sections = [...document.querySelectorAll('h2')];
const links = [...document.querySelectorAll('nav a')];
function highlight() {
  const current = sections.findLastIndex(s => s.getBoundingClientRect().top <= 110);
  links.forEach((a,i) => {
    if (i === current) a.setAttribute('aria-current','location');
    else a.removeAttribute('aria-current');
  });
}
window.addEventListener('scroll',highlight,{passive:true});
highlight();
