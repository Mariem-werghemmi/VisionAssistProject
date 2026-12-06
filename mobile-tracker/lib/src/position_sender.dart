import 'dart:convert';

import 'package:http/http.dart' as http;

import 'position_queue.dart';

enum SendOutcome {
  /// 2xx : retirer de la file.
  ok,

  /// 401/403 : token invalide ou expiré. On garde la position, on arrête le lot.
  unauthorized,

  /// 400/422 : le serveur refuse cette donnée précise. La renvoyer bloquerait
  /// toute la file : on la retire.
  rejected,

  /// Réseau coupé, délai dépassé, 404, 5xx… : on garde et on réessaie plus tard.
  retryLater,
}

class SendResult {
  const SendResult(this.outcome, {this.statusCode, required this.detail});

  final SendOutcome outcome;
  final int? statusCode;
  final String detail;
}

/// POST {URL}/positions  —  Authorization: Bearer {token}
class PositionSender {
  PositionSender({required String serverUrl, required String token, http.Client? client})
      : _endpoint = Uri.parse('${serverUrl.trim().replaceAll(RegExp(r'/+$'), '')}/positions'),
        _token = token.trim(),
        _client = client ?? http.Client();

  final Uri _endpoint;
  final String _token;
  final http.Client _client;

  static const _timeout = Duration(seconds: 10);

  Future<SendResult> send(PendingPosition p) async {
    final http.Response res;
    try {
      res = await _client
          .post(
            _endpoint,
            headers: {
              'Authorization': 'Bearer $_token',
              'Content-Type': 'application/json',
              'Accept': 'application/json',
            },
            body: jsonEncode(p.toJson()),
          )
          .timeout(_timeout);
    } catch (_) {
      // SocketException, TimeoutException, ClientException, HandshakeException…
      return const SendResult(SendOutcome.retryLater, detail: 'Réseau indisponible');
    }

    final code = res.statusCode;
    if (code >= 200 && code < 300) {
      return SendResult(SendOutcome.ok, statusCode: code, detail: 'OK');
    }
    if (code == 401 || code == 403) {
      return SendResult(SendOutcome.unauthorized,
          statusCode: code, detail: 'Token refusé ($code) : vérifiez le token');
    }
    if (code == 400 || code == 422) {
      return SendResult(SendOutcome.rejected,
          statusCode: code, detail: 'Position refusée par le serveur ($code)');
    }
    if (code == 404) {
      return SendResult(SendOutcome.retryLater,
          statusCode: code, detail: 'Adresse introuvable (404) : vérifiez l\'URL');
    }
    return SendResult(SendOutcome.retryLater,
        statusCode: code, detail: 'Erreur serveur ($code)');
  }

  void close() => _client.close();
}
