import { createCameraFeed } from "@/components/gpu/camera-feed";

// The hero diorama's camera, published by start-scene.ts after every frame it draws (null while it
// is not drawing), so the hero's vgpu backdrop (components/landing/hero-backdrop.tsx) continues the
// scene in the same perspective.
export const heroView = createCameraFeed();
