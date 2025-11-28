declare module 'react-native-palette' {
  interface PaletteOptions {
    numberOfColors?: number;
    quality?: 'high' | 'medium' | 'low';
    maxDimension?: number;
  }

  interface PaletteResult {
    colors?: string[];
    vibrant?: string;
    darkVibrant?: string;
    lightVibrant?: string;
    muted?: string;
    darkMuted?: string;
    lightMuted?: string;
  }

  interface PaletteCreateOptions {
    image: string;
    options?: PaletteOptions;
  }

  interface Swatch {
    r: number;
    g: number;
    b: number;
    population: number;
    rgb: string;
  }

  export function createPalette(options: PaletteCreateOptions): Promise<PaletteResult>;
  
  // Static methods
  export function getAllSwatchesFromUrl(imageUrl: string, callback: (error: any, swatches: Swatch[]) => void): void;
  
  // Default export
  const Palette: {
    getAllSwatchesFromUrl: typeof getAllSwatchesFromUrl;
  };
  
  export default Palette;
} 