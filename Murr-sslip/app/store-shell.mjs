// The shop, price list and articles all use the same controls and route order.
// These marks share the shop cat's ears, cream eyes and terracotta accents.
// Coordinates are drawn for 24–28px slots; no external icons or font required.
const ink='#252421',orange='#c85533',paper='#fff6e2';
function kitten(x,y,scale,angle,look=0){
 return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})" fill="${ink}">
  <path d="M-10 1-10.6-8.5Q-10.6-10.5-9-9.4L-4.1-6Q0-7.3 4.1-6L9-9.4Q10.6-10.5 10.6-8.5L10 1Q10 9 0 9T-10 1Z"/>
  <g fill="${paper}"><ellipse cx="-3.9" cy=".3" rx="2.35" ry="3.3"/><ellipse cx="3.9" cy=".3" rx="2.35" ry="3.3"/></g>
  <g transform="translate(${look} .5)"><ellipse cx="-3.9" rx="1.1" ry="2"/><ellipse cx="3.9" rx="1.1" ry="2"/></g>
  <path fill="#f19264" d="M-1.6 3.5Q0 2.8 1.6 3.5L0 5Z"/>
 </g>`;
}
const marks={
 home:`<path fill="${paper}" stroke="${orange}" stroke-width="2.3" d="M5 12V26Q5 28 7 28H25Q27 28 27 26V12L16 4Z"/>
  <path fill="none" stroke="${orange}" stroke-width="3" d="M2.1 14 15 3.5Q16 2.7 17 3.5L29.9 14M25 9V5"/>
  ${kitten(16,21,.76,-4,.45)}`,
 prices:`<g transform="rotate(39 16 16)">
  <path fill="#ffd7b1" stroke="${orange}" stroke-width="2.2" d="M6 11Q6 9.7 7 8.6L13 2.6Q14 1.6 16 1.6T19 2.6L25 8.6Q26 9.7 26 11V26Q26 29 23 29H9Q6 29 6 26Z"/>
  <circle cx="16" cy="6.8" r="2" fill="${orange}"/>
  <g fill="${ink}"><ellipse cx="10.6" cy="16.3" rx="1.55" ry="2.1" transform="rotate(-23 10.6 16.3)"/>
   <ellipse cx="14" cy="13.4" rx="1.6" ry="2.2"/><ellipse cx="18" cy="13.4" rx="1.6" ry="2.2"/>
   <ellipse cx="21.4" cy="16.3" rx="1.55" ry="2.1" transform="rotate(23 21.4 16.3)"/>
   <path d="M11 22Q11 20.6 13.5 18Q16 15.2 18.5 18Q21 20.6 21 22C21 26 17.6 23.7 16 23.7S11 26 11 22"/></g>
 </g>`,
 guides:`${kitten(16,11.3,.94,-5)}
  <path fill="${paper}" stroke="${orange}" stroke-width="2.15" d="M16 17Q9.6 13.1 2.1 14.5V27Q9.2 25.7 16 29.5Q22.8 25.7 29.9 27V14.5Q22.4 13.1 16 17Z M16 17V29.5"/>
  <path fill="none" stroke="#e29a6e" stroke-width="1.6" d="M6 19Q9 19 12 20.3M20 20.3Q23 19 26 19"/>
  <path stroke="${ink}" stroke-width="3.7" d="M6.4 14.3v1.6M25.6 14.3v1.6"/>`,
 payment:`${kitten(18,10.3,.83,7,-.5)}
  <path fill="#ffd7b1" stroke="${orange}" stroke-width="2.3" d="M1.5 7H5.5L9.7 21.5Q10.2 23 12 23H25L30 14H7.6"/>
  <path stroke="${orange}" stroke-width="1.9" d="M14.4 17.4 14.9 19.8M19.1 17.4 19 19.8M23.8 17.4 23 19.8"/>
  <g fill="${ink}"><circle cx="12.4" cy="27.8" r="2.25"/><circle cx="23.6" cy="27.8" r="2.25"/></g>`,
 support:`<path fill="none" stroke="${orange}" stroke-width="2.4" d="M3.3 17.5V15a12.7 12.7 0 1 1 25.4 0v3M28.7 19Q28.7 28.5 18.5 28.5"/>
  ${kitten(16,16,.91,0,.4)}
  <g fill="${orange}"><rect x="1" y="13.8" width="4.7" height="9.4" rx="2.3"/><rect x="26.3" y="13.8" width="4.7" height="9.4" rx="2.3"/><rect x="14" y="26.4" width="7.5" height="4.2" rx="2.1"/></g>`
};
const tabs=[['/','Главная','home'],['/prices','Цены','prices'],['/guides','Гайды','guides'],['/payment','Как купить','payment'],['/support','Помощь','support']];
function navigation(path){
 return tabs.map(([url,label,mark])=>{
  const icon=`<svg class="nav-cat nav-cat-${mark}" width="28" height="28" viewBox="0 0 32 32" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${marks[mark]}</svg>`;
  return `<a href="${url}"${url===path?' aria-current="page"':''}>${icon}${label}</a>`;
 }).join('');
}
export const menuLinks=navigation();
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
