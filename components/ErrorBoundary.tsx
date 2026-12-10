import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, RotateCcw } from 'lucide-react-native';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Root React Error Boundary preventing white-screen crashes on unexpected
 * runtime render errors and offering 1-tap recovery.
 */
export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Lỗi hiển thị không xác định.',
    };
  }

  componentDidCatch(error: Error): void {
    // Keep error captured safely inside boundary state
    if (!this.state.hasError) {
      this.setState({
        hasError: true,
        errorMessage: error?.message || 'Lỗi hiển thị không xác định.',
      });
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <View style={styles.card}>
            <View style={styles.iconCircle}>
              <AlertTriangle size={28} color="#F97316" />
            </View>
            <Text style={styles.title}>Đã xảy ra sự cố hiển thị</Text>
            <Text style={styles.subtitle}>
              Chạm vào nút bên dưới để tải lại ứng dụng an toàn. Dữ liệu công
              việc của bạn vẫn được lưu nguyên vẹn trên máy.
            </Text>
            {Boolean(this.state.errorMessage) && (
              <Text numberOfLines={2} style={styles.detail}>
                {this.state.errorMessage}
              </Text>
            )}
            <Pressable onPress={this.handleReset} style={styles.reloadBtn}>
              <RotateCcw size={16} color="#FFFFFF" />
              <Text style={styles.reloadBtnText}>Tải lại ứng dụng</Text>
            </Pressable>
          </View>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF9F6',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 6,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFEDD5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1C1917',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: '#57534E',
    textAlign: 'center',
    marginTop: 8,
  },
  detail: {
    fontSize: 11,
    color: '#A8A29E',
    textAlign: 'center',
    marginTop: 8,
  },
  reloadBtn: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F97316',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
  },
  reloadBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
