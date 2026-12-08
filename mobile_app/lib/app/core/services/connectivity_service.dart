import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:get/get.dart';

/// Coarse network signal. The rider flow still treats any failed request as
/// offline, because "connected to Wi-Fi" does not mean "can reach the server".
class ConnectivityService extends GetxService {
  final RxBool online = true.obs;
  StreamSubscription<List<ConnectivityResult>>? _sub;

  Future<ConnectivityService> init() async {
    final c = Connectivity();
    online.value = _isOnline(await c.checkConnectivity());
    _sub = c.onConnectivityChanged.listen((r) => online.value = _isOnline(r));
    return this;
  }

  bool _isOnline(List<ConnectivityResult> r) => r.any((x) => x != ConnectivityResult.none);

  @override
  void onClose() {
    _sub?.cancel();
    super.onClose();
  }
}
