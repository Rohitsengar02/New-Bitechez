// From api_pos_printer (MIT License, Copyright (c) 2026 Permanent Innovations): https://pub.dev/packages/api_pos_printer
package com.iposprinter.iposprinterservice;

interface IPosPrinterCallback {
    void onRunResult(boolean isSuccess);
    void onReturnString(String result);
}
