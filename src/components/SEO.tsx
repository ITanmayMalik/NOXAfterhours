import { useEffect } from 'react';

interface SEOProps {
  title: string;
  description: string;
  canonical?: string;
  image?: string;
  type?: 'website' | 'product' | 'article';
  robots?: string;
  structuredData?: Record<string, unknown> | Record<string, unknown>[];
  keywords?: string;
}

export default function SEO({ title, description, canonical, image, type = 'website', robots = 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1', structuredData, keywords }: SEOProps) {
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
    setMetaTag('robots', robots);
    setMetaTag('googlebot', robots);
    setMetaTag('bingbot', robots);
    setMetaTag('author', 'The NOX Projects');
    setMetaTag('application-name', 'NOX. Afterhours');
    if (keywords) {
      setMetaTag('keywords', keywords);
    } else {
      document.querySelector('meta[name="keywords"]')?.remove();
    }
    
    // 2. Open Graph tags
    setMetaTag('og:type', type, true);
    setMetaTag('og:title', title, true);
    setMetaTag('og:description', description, true);
    if (canonical) setMetaTag('og:url', canonical, true);
    if (image) setMetaTag('og:image', image, true);
    setMetaTag('og:site_name', 'NOX AFTERHOURS', true);
    setMetaTag('og:locale', 'en_CA', true);

    // 3. Twitter tags
    setMetaTag('twitter:card', image ? 'summary_large_image' : 'summary');
    setMetaTag('twitter:title', title);
    setMetaTag('twitter:description', description);
    if (canonical) setMetaTag('twitter:url', canonical);
    if (image) setMetaTag('twitter:image', image);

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

    document.querySelectorAll('script[data-nox-seo-jsonld="true"]').forEach(node => node.remove());
    if (structuredData) {
      const entries = Array.isArray(structuredData) ? structuredData : [structuredData];
      entries.forEach((entry) => {
        const script = document.createElement('script');
        script.type = 'application/ld+json';
        script.setAttribute('data-nox-seo-jsonld', 'true');
        script.textContent = JSON.stringify(entry);
        document.head.appendChild(script);
      });
    }
  }, [title, description, canonical, image, type, robots, structuredData, keywords]);

  return null;
}
