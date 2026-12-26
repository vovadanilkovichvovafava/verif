// The shop, price list and articles all use the same controls and route order.
const book='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="18" height="18" aria-hidden="true"><path d="M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v14"/></svg>';
const tabs=[['/','Главная'],['/prices','Цены'],['/guides','Гайды'],['/payment','Как купить'],['/support','Помощь']];
export const menuLinks=tabs.map(([url,label])=>`<a href="${url}">${label}</a>`).join('');
function navigation(path){
 return tabs.map(([url,label])=>`<a href="${url}"${url===path?' aria-current="page"':''}${url==='/guides'?' class="guide-link"':''}>${url==='/guides'?book:''}${label}</a>`).join('');
}
export const storeHeader=path=>`<header><div class="wrap bar">
<a class="brand" href="/" aria-label="Murr, главная"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 46 44" width="40" height="38" aria-hidden="true"><path fill="#252421" d="M4 23 3 6Q3 2 7 5L16 11Q23 9 30 11L39 4Q43 1 43 7L42 23Q44 41 23 41Q2 41 4 23Z"/><g transform="rotate(-7 23 25)"><ellipse fill="#fff6e2" cx="16" cy="24" rx="5" ry="7"/><ellipse fill="#fff6e2" cx="30" cy="24" rx="5" ry="7"/><ellipse cx="17.4" cy="23" rx="2.4" ry="4.3"/><ellipse cx="31.4" cy="23" rx="2.4" ry="4.3"/><path fill="#e4774a" d="M20 30Q23 28 26 30L23 33Z"/></g><path fill="#d5633e" d="m22 0 1.8 4 4.2 1.4-4.2 1.3L22 11l-1.6-4.3-4.5-1.3L20.4 4Z"/></svg><span>Murr</span></a>
<nav aria-label="Основная навигация">${navigation(path)}</nav>
<section class="actions"><a id="manage" hidden title="Управление магазином" aria-label="Админка" class="round"><i data-i="manage"></i></a>
<label class="cur" hidden><select id="currency" aria-label="Валюта цен"></select></label>
<button class="round fav-header" data-a="saved" aria-label="Избранное"><i data-i="heart"></i><b id="nfav" hidden></b></button>
<button class="round cart-header" data-a="cart" aria-label="Корзина"><i data-i="bag"></i><b id="nbag" hidden></b></button>
<button class="user" data-a="user" aria-label="Личный кабинет"><i data-i="user"></i><span>Кабинет</span><b id="nmail" hidden></b></button>
<button class="round mobile" data-a="menu" aria-label="Меню"><i data-i="menu"></i></button>
</section>
</div></header>`;
export const storeDialogs=`<button id="help" class="help" data-a="support" aria-label="Поддержка" hidden><i data-i="chat"></i><span>Поддержка</span><b id="nhelp" hidden></b></button>
<div id="hello" class="hello" role="status" hidden></div>
<dialog id="modal" aria-labelledby="dtitle"><section id="panel"></section></dialog><dialog id="alarm" aria-labelledby="altitle"></dialog><div class="toast" role="status" aria-live="polite"></div><script src="/app.js" defer></script>`;
