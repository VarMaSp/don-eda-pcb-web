
(()=>{const page=document.getElementById('studio-intro');page.addEventListener('click',event=>{const link=event.target.closest('a[href="#login"]');if(!link)return;event.preventDefault();page.hidden=true;document.getElementById('root')?.querySelector('input')?.focus({preventScroll:true});scrollTo(0,0)});})();
