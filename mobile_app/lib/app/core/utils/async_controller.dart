import 'package:get/get.dart';

import '../services/api_client.dart';

/// Minimal load/refresh/error state for screens backed by one API call.
abstract class AsyncController<T> extends GetxController {
  final data = Rxn<T>();
  final loading = false.obs;
  final error = RxnString();

  Future<T> fetch();

  @override
  void onInit() {
    super.onInit();
    load();
  }

  Future<void> load() async {
    loading.value = true;
    error.value = null;
    try {
      data.value = await fetch();
    } catch (e) {
      error.value = ApiClient.toApiException(e).message;
    } finally {
      loading.value = false;
    }
  }
}
