/// <reference types="vite/client" />

// Vite worker imports (used by Monaco bootstrap).
declare module '*?worker' {
  const workerConstructor: {
    new (): Worker;
  };
  export default workerConstructor;
}
