import { toByteArray } from 'base64-js';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import jpeg from 'jpeg-js';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Dimensions, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

// --- Type Definitions ---
interface RGBColor {
  r: number;
  g: number;
  b: number;
}

interface ColorResult {
  color: RGBColor;
  percentage: number;
}

interface DetectedColor {
  color: RGBColor;
  count: number;
}

// --- Helper Functions for Color Analysis ---

// Function to calculate Euclidean distance between two RGB colors
function colorDistance(rgb1: RGBColor, rgb2: RGBColor): number {
  const dr = rgb1.r - rgb2.r;
  const dg = rgb1.g - rgb2.g;
  const db = rgb1.b - rgb2.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

// Function to check if two colors are similar within a threshold
function areColorsSimilar(rgb1: RGBColor, rgb2: RGBColor, threshold: number = 50): boolean {
  return colorDistance(rgb1, rgb2) < threshold;
}

// Function to convert hex color to RGB
function hexToRgb(hex: string): RGBColor {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : { r: 0, g: 0, b: 0 };
}

// --- Main Component ---

const ColorDetectionApp: React.FC = () => {
  const [permission, requestPermission] = useCameraPermissions();
  const [dominantColors, setDominantColors] = useState<ColorResult[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastCaptureTime, setLastCaptureTime] = useState<Date | null>(null);
  const [isOffColor, setIsOffColor] = useState(false);
  const cameraRef = useRef<CameraView>(null);

  // Get screen dimensions for ROI
  const { width: screenWidth, height: screenHeight } = Dimensions.get('window');
  const roiSize = Math.min(screenWidth, screenHeight) * 0.6; // 60% of the smaller dimension

  // Auto-capture every 15 seconds
  useEffect(() => {
    if (!permission?.granted) return;

    const interval = setInterval(() => {
      captureAndProcessFrame();
    }, 15000);

    return () => clearInterval(interval);
  }, [permission?.granted]);

  const captureAndProcessFrame = async () => {
    if (!cameraRef.current || isProcessing) return;

    try {
      setIsProcessing(true);
      setLastCaptureTime(new Date());

      // Take a photo
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.5, // Lower quality for faster processing
        base64: false,
      });

      if (!photo) {
        throw new Error('Failed to take picture');
      }

      // Process the captured image
      await processFrameForColors(photo);

    } catch (error) {
      console.error('Error capturing frame:', error);
      Alert.alert('Error', 'Failed to capture frame');
    } finally {
      setIsProcessing(false);
    }
  };

  const processFrameForColors = async (photo: any) => {
    try {
      // Calculate the ROI dimensions (center square)
      const photoWidth = photo.width;
      const photoHeight = photo.height;
      
      // Calculate crop dimensions to match the ROI overlay
      const cropSize = Math.min(photoWidth, photoHeight) * 0.6; // Match the UI overlay size
      const cropX = (photoWidth - cropSize) / 2;
      const cropY = (photoHeight - cropSize) / 2;
      
      // First crop to ROI, then resize for processing
      const manipulatedImage = await ImageManipulator.manipulateAsync(
        photo.uri,
        [
          {
            crop: {
              originX: cropX,
              originY: cropY,
              width: cropSize,
              height: cropSize
            }
          },
          { resize: { width: 200, height: 200 } }
        ],
        { format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );

      if (!manipulatedImage.base64) {
        throw new Error('Failed to get base64 data');
      }

      // Convert base64 to pixel data
      const pixelData = await getPixelDataFromBase64(manipulatedImage.base64);
      
      // Analyze colors using grid approach
      const results = analyzeColorsInGrid(pixelData, 200, 200, 10, 10);
      
      setDominantColors(results);
      
      // Check if the color is uniform (100% one color)
      if (results.length > 1 || (results.length === 1 && results[0].percentage < 99.9)) {
        setIsOffColor(true);
      } else {
        setIsOffColor(false);
      }

    } catch (error) {
      console.error('Error processing image:', error);
      Alert.alert('Error', 'Failed to process image');
    }
  };

  const getPixelDataFromBase64 = async (base64Data: string): Promise<RGBColor[]> => {
    try {
      const rawImageData = toByteArray(base64Data);
      const decoded = jpeg.decode(rawImageData, { useTArray: true });

      const pixels: RGBColor[] = [];
      // The data is a flat array of R, G, B, A values.
      for (let i = 0; i < decoded.data.length; i += 4) {
        pixels.push({
          r: decoded.data[i],
          g: decoded.data[i + 1],
          b: decoded.data[i + 2],
        });
      }
      return pixels;
    } catch (error) {
      console.error('Error decoding JPEG:', error);
      throw new Error('Failed to decode image data');
    }
  };

  const analyzeColorsInGrid = (
    pixelData: RGBColor[], 
    width: number, 
    height: number, 
    gridX: number, 
    gridY: number
  ): ColorResult[] => {
    const cellWidth = Math.floor(width / gridX);
    const cellHeight = Math.floor(height / gridY);
    const cellColors: RGBColor[] = [];

    // Calculate average color for each grid cell
    for (let y = 0; y < gridY; y++) {
      for (let x = 0; x < gridX; x++) {
        let rSum = 0, gSum = 0, bSum = 0, pixelCount = 0;

        // Calculate bounds for this cell
        const startX = x * cellWidth;
        const endX = Math.min((x + 1) * cellWidth, width);
        const startY = y * cellHeight;
        const endY = Math.min((y + 1) * cellHeight, height);

        // Sum all pixels in this cell
        for (let j = startY; j < endY; j++) {
          for (let i = startX; i < endX; i++) {
            const pixelIndex = j * width + i;
            if (pixelIndex < pixelData.length) {
              const pixel = pixelData[pixelIndex];
              rSum += pixel.r;
              gSum += pixel.g;
              bSum += pixel.b;
              pixelCount++;
            }
          }
        }

        if (pixelCount > 0) {
          cellColors.push({
            r: Math.floor(rSum / pixelCount),
            g: Math.floor(gSum / pixelCount),
            b: Math.floor(bSum / pixelCount),
          });
        }
      }
    }

    // Group similar colors
    const detectedColors: { [key: string]: DetectedColor } = {};
    
    cellColors.forEach(cellColor => {
      let foundMatch = false;
      
      for (const existingColorKey in detectedColors) {
        const existingColor = JSON.parse(existingColorKey);
        if (areColorsSimilar(cellColor, existingColor)) {
          detectedColors[existingColorKey].count++;
          foundMatch = true;
          break;
        }
      }
      
      if (!foundMatch) {
        detectedColors[JSON.stringify(cellColor)] = { 
          color: cellColor, 
          count: 1 
        };
      }
    });

    // Convert to results array
    const totalCells = cellColors.length;
    const results: ColorResult[] = Object.values(detectedColors).map(item => ({
      color: item.color,
      percentage: (item.count / totalCells) * 100,
    }));

    // Sort by percentage
    results.sort((a, b) => b.percentage - a.percentage);

    return results;
  };

  const handleManualCapture = () => {
    captureAndProcessFrame();
  };

  if (!permission) {
    // Camera permissions are still loading.
    return <View />;
  }

  if (!permission.granted) {
    // Camera permissions are not granted yet.
    return (
      <View style={styles.container}>
        <Text style={styles.permissionText}>We need your permission to show the camera</Text>
        <Button onPress={requestPermission} title="Grant Permission" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView 
        ref={cameraRef}
        style={styles.camera} 
        facing="back"
      >
        <View style={styles.overlay}>
          <View style={styles.header}>
            <Text style={styles.title}>Color Detection</Text>
            <TouchableOpacity 
              style={styles.captureButton}
              onPress={handleManualCapture}
              disabled={isProcessing}
            >
              <Text style={styles.captureButtonText}>
                {isProcessing ? 'Processing...' : 'Capture'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </CameraView>
      
      {/* ROI Overlay */}
      <View style={[styles.roiOverlay, {
        width: roiSize,
        height: roiSize,
        left: (screenWidth - roiSize) / 2,
        top: (screenHeight - roiSize) / 2,
        borderColor: isProcessing ? '#FFC107' : 'white'
      }]} />
      
      {/* OFF COLOR notification */}
      {isOffColor && (
        <View style={styles.offColorContainer}>
          <Text style={styles.offColorText}>OFF COLOR</Text>
        </View>
      )}

      <View style={styles.resultsContainer}>
        <Text style={styles.resultsTitle}>Color Analysis Results:</Text>
        
        {lastCaptureTime && (
          <Text style={styles.timestamp}>
            Last capture: {lastCaptureTime.toLocaleTimeString()}
          </Text>
        )}

        {dominantColors.length > 0 ? (
          dominantColors.slice(0, 5).map((item, index) => (
            <View key={index} style={styles.colorItem}>
              <View style={[
                styles.colorSwatch,
                { backgroundColor: `rgb(${item.color.r},${item.color.g},${item.color.b})` }
              ]} />
              <View style={styles.colorInfo}>
                <Text style={styles.colorText}>
                  RGB({item.color.r}, {item.color.g}, {item.color.b})
                </Text>
                <Text style={styles.percentageText}>
                  {item.percentage.toFixed(1)}%
                </Text>
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.waitingText}>
            {isProcessing ? 'Processing frame...' : 'Waiting for frame capture...'}
          </Text>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
    alignContent: 'center'
  },
  camera: {
    flex: 1,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    paddingTop: 60,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'white',
  },
  captureButton: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  captureButtonText: {
    color: 'white',
    fontWeight: 'bold',
  },
  resultsContainer: {
    backgroundColor: 'white',
    padding: 20,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '40%',
  },
  resultsTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  timestamp: {
    fontSize: 12,
    color: '#666',
    marginBottom: 15,
  },
  colorItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    padding: 10,
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
  },
  colorSwatch: {
    width: 40,
    height: 40,
    borderRadius: 8,
    marginRight: 15,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  colorInfo: {
    flex: 1,
  },
  colorText: {
    fontSize: 14,
    fontWeight: '500',
  },
  percentageText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#007AFF',
  },
  waitingText: {
    textAlign: 'center',
    color: '#666',
    fontStyle: 'italic',
  },
  permissionText: {
    textAlign: 'center',
    color: 'white',
    marginBottom: 20,
    fontSize: 18,
  },
  roiOverlay: {
    position: 'absolute',
    borderWidth: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 10,
  },
  offColorContainer: {
    position: 'absolute',
    top: 120,
    alignSelf: 'center',
    backgroundColor: 'rgba(255, 0, 0, 0.7)',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  offColorText: {
    color: 'white',
    fontSize: 24,
    fontWeight: 'bold',
  },
});

export default ColorDetectionApp;