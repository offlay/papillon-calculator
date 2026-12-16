// Request the illustration early only when opening the homepage.
if(!location.hash||location.hash==='#/'||location.hash==='#'){
  const link=document.createElement('link');link.rel='preload';link.as='image';link.href='assets/hero-dogs-1280.webp';
  link.imageSrcset='assets/hero-dogs-640.webp 640w, assets/hero-dogs-1280.webp 1280w';
  link.imageSizes='(max-width: 520px) calc(100vw - 40px), (max-width: 800px) 45vw, 580px';link.fetchPriority='high';document.head.append(link);
}
