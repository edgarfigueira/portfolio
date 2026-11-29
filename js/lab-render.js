(function(){
  function updateLabCounts(){
    const countEl=document.getElementById('labTermsCount');
    if(!countEl) return;
    const total=Array.isArray(window.GLOSSARY)?window.GLOSSARY.length:0;
    const unit=window.siteI18n?window.siteI18n.t('lab_terms_count_unit'):'termos';
    if(total>0){
      countEl.textContent=`${total} ${unit}`;
    }
  }

  window.onSiteDataReady(()=>{
    updateLabCounts();
    window.addEventListener('site-language-change',updateLabCounts);
  });
})();
