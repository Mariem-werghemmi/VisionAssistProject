import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:visionassist_tracker/src/position_queue.dart';
import 'package:visionassist_tracker/src/settings_store.dart';
import 'package:visionassist_tracker/src/tracker_state.dart';

void main() {
  test('le corps JSON a le format attendu par le backend', () {
    final p = PendingPosition(
      latitude: 36.8065,
      longitude: 10.1815,
      timestamp: DateTime.utc(2026, 12, 5, 14, 3, 22),
    );
    expect(p.toJson(), {
      'latitude': 36.8065,
      'longitude': 10.1815,
      'timestamp': '2026-12-05T14:03:22.000Z',
    });
  });

  test('la batterie du téléphone est envoyée quand elle est connue', () {
    final p = PendingPosition(
      latitude: 36.8065,
      longitude: 10.1815,
      timestamp: DateTime.utc(2026, 12, 5, 14, 3, 22),
      batteryLevel: 78,
    );
    expect(p.toJson()['battery_level'], 78);
    expect(PendingPosition.fromJson(p.toJson()).batteryLevel, 78);
  });

  test('la file d\'attente survit à un rechargement et reste FIFO', () async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    final q = await PositionQueue.load(prefs);
    for (var i = 0; i < 3; i++) {
      q.add(PendingPosition(latitude: i.toDouble(), longitude: 0, timestamp: DateTime.utc(2026)));
    }
    await q.save(force: true);

    final reloaded = await PositionQueue.load(prefs);
    expect(reloaded.length, 3);
    expect(reloaded.first.latitude, 0);
  });

  test('la file jette les plus anciennes au-delà de maxSize', () async {
    SharedPreferences.setMockInitialValues({});
    final q = await PositionQueue.load(await SharedPreferences.getInstance());
    for (var i = 0; i < PositionQueue.maxSize + 2; i++) {
      q.add(PendingPosition(latitude: i.toDouble(), longitude: 0, timestamp: DateTime.utc(2026)));
    }
    expect(q.length, PositionQueue.maxSize);
    expect(q.first.latitude, 2);
  });

  test('l\'état traverse les isolates sans perte', () {
    final s = TrackerState(
      running: true,
      health: TrackerHealth.offline,
      message: 'Réseau indisponible',
      lastLat: 1.5,
      lastLng: 2.5,
      lastSentAt: DateTime.utc(2026, 12, 5),
      queueSize: 7,
    );
    final back = TrackerState.fromMap(s.toMap());
    expect(back.health, TrackerHealth.offline);
    expect(back.queueSize, 7);
    expect(back.lastLat, 1.5);
  });

  test('validation de l\'URL', () {
    expect(TrackerSettings.validateUrl('https://api.visionassist.fr'), isNull);
    expect(TrackerSettings.validateUrl('http://192.168.1.20:8000'), isNull);
    expect(TrackerSettings.validateUrl('api.visionassist.fr'), isNotNull);
    expect(TrackerSettings.validateUrl('ftp://x'), isNotNull);
  });
}
