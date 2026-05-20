import { useEffect } from 'react';

interface SEOProps {
  title: string;
  description: string;
  canonical?: string;
  image?: string;
}

export default function SEO({ title, description, canonical, image }: SEOProps) {
  useEffect(() => {
    // 1. Update standard tags
    document.title = title;
    
    const setMetaTag = (name: string, content: string, isProperty = false) => {
      const attribute = isProperty ? 'property' : 'name';
      let tag = document.querySelector(`meta[${attribute}="${name}"]`);
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute(attribute, name);
        document.head.appendChild(tag);
      }
      tag.setAttribute('content', content);
    };

    setMetaTag('title', title);
    setMetaTag('description', description);
    
    // 2. Open Graph tags
    setMetaTag('og:title', title, true);
    setMetaTag('og:description', description, true);
    if (image) setMetaTag('og:image', image, true);

    // 3. Twitter tags
    setMetaTag('twitter:title', title, true);
    setMetaTag('twitter:description', description, true);
    if (image) setMetaTag('twitter:image', image, true);

    // 4. Canonical URL
    if (canonical) {
      let canonicalTag = document.querySelector('link[rel="canonical"]');
      if (!canonicalTag) {
        canonicalTag = document.createElement('link');
        canonicalTag.setAttribute('rel', 'canonical');
        document.head.appendChild(canonicalTag);
      }
      canonicalTag.setAttribute('href', canonical);
    }
  }, [title, description, canonical, image]);

  return null;
}
