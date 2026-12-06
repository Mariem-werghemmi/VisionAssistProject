import 'package:shared_preferences/shared_preferences.dart';

/// Réglages saisis à l'écran, relus par le service d'arrière-plan.
class TrackerSettings {
  const TrackerSettings({required this.serverUrl, required this.token});

  final String serverUrl;
  final String token;

  bool get isComplete => validateUrl(serverUrl) == null && token.isNotEmpty;

  /// Renvoie un message d'erreur, ou null si l'URL est utilisable.
  static String? validateUrl(String url) {
    final uri = Uri.tryParse(url.trim());
    if (uri == null || !uri.hasAuthority || !(uri.scheme == 'http' || uri.scheme == 'https')) {
      return 'URL invalide (ex. https://api.visionassist.fr ou http://192.168.1.20:8000)';
    }
    return null;
  }
}

class SettingsStore {
  static const _kUrl = 'server_url';
  static const _kToken = 'bearer_token';

  /// Le service tourne dans un autre isolate : on relit toujours le disque.
  static Future<TrackerSettings> load() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    return TrackerSettings(
      serverUrl: prefs.getString(_kUrl) ?? '',
      token: prefs.getString(_kToken) ?? '',
    );
  }

  static Future<void> save(TrackerSettings s) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kUrl, s.serverUrl.trim());
    await prefs.setString(_kToken, s.token.trim());
  }
}
