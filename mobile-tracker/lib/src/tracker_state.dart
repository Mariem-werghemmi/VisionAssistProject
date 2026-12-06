/// État publié par le service d'arrière-plan vers l'écran.
/// Transite entre isolates : uniquement des types simples dans toMap().
enum TrackerHealth { stopped, starting, waitingGps, ok, offline, error }

class TrackerState {
  const TrackerState({
    required this.running,
    required this.health,
    required this.message,
    this.lastLat,
    this.lastLng,
    this.lastSentAt,
    this.queueSize = 0,
  });

  static const stopped = TrackerState(
    running: false,
    health: TrackerHealth.stopped,
    message: 'Suivi arrêté',
  );

  final bool running;
  final TrackerHealth health;
  final String message;

  /// Dernière position effectivement acceptée par le serveur.
  final double? lastLat;
  final double? lastLng;
  final DateTime? lastSentAt;

  /// Positions en attente d'envoi (réseau coupé).
  final int queueSize;

  Map<String, dynamic> toMap() => {
        'running': running,
        'health': health.name,
        'message': message,
        'lastLat': lastLat,
        'lastLng': lastLng,
        'lastSentAt': lastSentAt?.toUtc().toIso8601String(),
        'queueSize': queueSize,
      };

  factory TrackerState.fromMap(Map<String, dynamic> m) {
    final sentAt = m['lastSentAt'] as String?;
    return TrackerState(
      running: m['running'] == true,
      health: TrackerHealth.values.asNameMap()[m['health']] ?? TrackerHealth.error,
      message: m['message'] as String? ?? '',
      lastLat: (m['lastLat'] as num?)?.toDouble(),
      lastLng: (m['lastLng'] as num?)?.toDouble(),
      lastSentAt: sentAt == null ? null : DateTime.parse(sentAt).toLocal(),
      queueSize: (m['queueSize'] as num?)?.toInt() ?? 0,
    );
  }

  /// Texte court pour la notification persistante.
  String get notificationText {
    final at = lastSentAt == null ? 'aucun envoi' : 'dernier envoi ${formatTime(lastSentAt!)}';
    final pending = queueSize > 0 ? ' · $queueSize en attente' : '';
    return '$message · $at$pending';
  }

  static String formatTime(DateTime t) {
    final l = t.toLocal();
    String two(int v) => v.toString().padLeft(2, '0');
    return '${two(l.hour)}:${two(l.minute)}:${two(l.second)}';
  }
}
