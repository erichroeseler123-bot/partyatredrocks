const SITE = "https://www.partyatredrocks.com";

export type GuideArticleJsonLdInput = {
  title: string;
  description: string;
  path: string;
  image?: string;
  datePublished?: string;
  dateModified?: string;
};

export function buildGuideArticleJsonLd(input: GuideArticleJsonLdInput) {
  const url = input.path.startsWith("http")
    ? input.path
    : `${SITE}${input.path.startsWith("/") ? input.path : `/${input.path}`}`;
  const imageUrl = input.image
    ? input.image.startsWith("http")
      ? input.image
      : `${SITE}${input.image.startsWith("/") ? input.image : `/${input.image}`}`
    : `${SITE}/hero/arrival.jpg`;

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.title,
    description: input.description,
    url,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
    image: [imageUrl],
    datePublished: input.datePublished ?? "2026-03-01",
    dateModified: input.dateModified ?? "2026-12-13",
    author: {
      "@type": "Organization",
      "@id": `${SITE}/#organization`,
      name: "Party at Red Rocks",
      url: SITE,
    },
    publisher: {
      "@type": "Organization",
      "@id": `${SITE}/#organization`,
      name: "Party at Red Rocks",
      url: SITE,
      logo: {
        "@type": "ImageObject",
        url: `${SITE}/brand/red-rocks-shuttle.png`,
      },
    },
  };
}
