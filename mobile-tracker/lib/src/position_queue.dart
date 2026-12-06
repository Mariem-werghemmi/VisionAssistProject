import 'dart:collection';
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

/// Une position en attente d'envoi (format exact du corps JSON envoyé).
class PendingPosition {
  const PendingPosition({
    required this.latitude,
    required this.longitude,
    required this.timestamp,
    this.batteryLevel,
  });

  final double latitude;
  final double longitude;
  final DateTime timestamp;

  /// Batterie du téléphone (0 à 100 %) au moment de la mesure ; absente si illisible.
  final int? batteryLevel;

  Map<String, dynamic> toJson() => {
        'latitude': latitude,
        'longitude': longitude,
        'timestamp': timestamp.toUtc().toIso8601String(),
        if (batteryLevel != null) 'battery_level': batteryLevel,
      };

  factory PendingPosition.fromJson(Map<String, dynamic> json) => PendingPosition(
        latitude: (json['latitude'] as num).toDouble(),
        longitude: (json['longitude'] as num).toDouble(),
        timestamp: DateTime.parse(json['timestamp'] as String),
        batteryLevel: (json['battery_level'] as num?)?.toInt(),
      );
}

/// File FIFO persistante : survit à une coupure réseau ET à un redémarrage
/// du service. Les plus anciennes positions partent en premier.
class PositionQueue {
  PositionQueue._(this._prefs, this._items);

  static const _key = 'pending_positions';

  /// ~5 h 30 de positions à raison d'une toutes les 4 s.
  /// Au-delà, on jette les plus anciennes (la position récente compte le plus).
  static const maxSize = 5000;

  /// Écrire 5000 entrées toutes les 4 s viderait la batterie :
  /// on sauvegarde au plus toutes les 20 s (et toujours à l'arrêt).
  static const _saveEvery = Duration(seconds: 20);

  final SharedPreferences _prefs;
  final ListQueue<PendingPosition> _items;
  bool _dirty = false;
  DateTime _lastSave = DateTime.fromMillisecondsSinceEpoch(0);

  static Future<PositionQueue> load(SharedPreferences prefs) async {
    final items = ListQueue<PendingPosition>();
    for (final raw in prefs.getStringList(_key) ?? const <String>[]) {
      try {
        items.add(PendingPosition.fromJson(jsonDecode(raw) as Map<String, dynamic>));
      } catch (_) {
        // Entrée corrompue : ignorée.
      }
    }
    return PositionQueue._(prefs, items);
  }

  int get length => _items.length;
  bool get isEmpty => _items.isEmpty;
  bool get isNotEmpty => _items.isNotEmpty;
  PendingPosition get first => _items.first;

  void add(PendingPosition p) {
    _items.addLast(p);
    while (_items.length > maxSize) {
      _items.removeFirst();
    }
    _dirty = true;
  }

  void removeFirst() {
    _items.removeFirst();
    _dirty = true;
  }

  Future<void> save({bool force = false}) async {
    if (!_dirty) return;
    final now = DateTime.now();
    // Une file vide coûte rien à écrire : on l'écrit tout de suite.
    if (!force && _items.isNotEmpty && now.difference(_lastSave) < _saveEvery) return;
    await _prefs.setStringList(
      _key,
      _items.map((p) => jsonEncode(p.toJson())).toList(growable: false),
    );
    _dirty = false;
    _lastSave = now;
  }
}
