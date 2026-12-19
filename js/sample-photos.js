// Real sample photo catalog provided by the user

export const SAMPLE_PHOTOS = [
  {
    id: 'jasmine',
    name: 'Melati Putih',
    speciesHint: 'jasmine',
    url: './samples/jasmine.jpg',
  },
  {
    id: 'marigold',
    name: 'Marigold Senja',
    speciesHint: 'marigold',
    url: './samples/marigold.jpg',
  },
  {
    id: 'white-roses',
    name: 'Mawar Putih',
    speciesHint: 'rose',
    url: './samples/white-roses.jpg',
  },
];

export function loadImageToCanvas(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      resolve(c);
    };
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}
