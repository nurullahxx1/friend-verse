const profiles = [
  { id: 'orange-tabby', name: 'Turuncu tekir', eye: 'Sarı', description: 'Belirgin çizgiler ve halkalı kuyruk.' },
  { id: 'scottish-fold', name: 'Gri tekir', eye: 'Yeşil', description: 'Koyu çizgiler ve beyaz göğüs.' },
  { id: 'black-cat', name: 'Siyah', eye: 'Sarı', description: 'Koyu tüyler ve hafif kalkık ön pati.' },
  { id: 'persian', name: 'Beyaz', eye: 'Kahverengi', description: 'Açık renk tüyler ve sakin bir oturuş.' },
  { id: 'siamese', name: 'Krem', eye: 'Mavi', description: 'Krem tüyler ve ince bir gövde.' },
  { id: 'maine-coon', name: 'Kahverengi-beyaz', eye: 'Kahverengi', description: 'Kahverengi ve beyaz tüy lekeleri.', animation: 'Animation', animationSpeed: .86 },
  { id: 'ragdoll', name: 'Gri-beyaz', eye: 'Mavi', description: 'Gri ve açık renkli tüy geçişleri.' },
  { id: 'calico', name: 'Üç renkli', eye: 'Yeşil', description: 'Beyaz, krem ve gri tüy lekeleri.' },
];

export const cats = profiles.map(profile => ({
  ...profile,
  model: `/cats/${profile.id}.glb`,
  preview: `/cats/${profile.id}.webp`,
  blinkPreview: `/cats/${profile.id}-blink.webp`,
  animation: profile.animation ?? 'Breathing',
}));
