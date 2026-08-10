import crypto from 'node:crypto';

const deckSeed = Array.from({ length: 8 }, (_, index) => {
  const number = index + 1;
  return { id: `deck-${number}`, number, name: `데크 ${number}`, cameraId: `CAM-0${number}`, sensorCount: 3 };
});

export function createDeckStore() {
  const latestEvents = new Map();
  return {
    list(ladles = []) {
      return deckSeed.map((deck) => {
        const currentLadles = ladles.filter((ladle) => ladle.deckId === deck.id);
        const event = latestEvents.get(deck.id);
        return {
          ...deck,
          currentLadles,
          currentLadle: currentLadles[0] || null,
          status: currentLadles.length ? '사용 중' : '비어 있음',
          sensorStatus: event ? 'CONNECTED' : 'WAITING',
          latestMeasurements: event?.measurements || null,
          lastSensorEventAt: event?.recordedAt || null,
          lastSensorSource: event?.source || null
        };
      });
    },
    recordEvent(input) {
      const event = {
        id: crypto.randomUUID(),
        deckId: input.deckId,
        ladleNumber: input.ladleNumber,
        source: input.source || 'deck-sensor',
        measurements: input.measurements || {},
        recordedAt: new Date().toISOString()
      };
      latestEvents.set(event.deckId, event);
      return event;
    }
  };
}
