document.addEventListener("DOMContentLoaded", () => {
  const hashParams = new URLSearchParams(window.location.hash.substring(1));

  const dynamicTitle = hashParams.get("title");
  if (dynamicTitle) {
    document.title = dynamicTitle;
  }

  const dynamicFaviconUrl = hashParams.get("faviconUrl");
  if (dynamicFaviconUrl) {
    const faviconElement = document.getElementById("favicon");
    if (faviconElement) {
      faviconElement.href = dynamicFaviconUrl;
    }
  }
});
