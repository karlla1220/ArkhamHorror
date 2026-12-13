import { ref, onMounted, onUnmounted } from 'vue';

export function IsMobile() {
  // Right from the first render, so nothing meant for a wide screen mounts for a frame on a phone.
  const isMobile = ref(typeof window !== 'undefined' && window.innerWidth <= 800);

  function updateIsMobile() {
    isMobile.value = window.innerWidth <= 800;
  }

  onMounted(() => {
    updateIsMobile();
    window.addEventListener('resize', updateIsMobile);
  });

  onUnmounted(() => {
    window.removeEventListener('resize', updateIsMobile);
  });

  return { isMobile };
}