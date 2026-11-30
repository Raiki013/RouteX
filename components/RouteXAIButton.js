import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Keyboard,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  GestureDetector,
  usePanGesture,
} from "react-native-gesture-handler";

import { supabase } from "../config/supabase";

// ============================================
// COLORS
// ============================================

const COLORS = {
  primary: "#286DF6",
  background: "#DDE6F4",
  surface: "#EFF4FC",
  text: "#17365F",
  muted: "#6F83A3",
  white: "#FFFFFF",
  border: "#D5E0F0",
  green: "#20A878",
  red: "#D9534F",
};

// ============================================
// SETTINGS
// ============================================

const BUTTON_SIZE = 58;
const BUTTON_RIGHT = 20;
const EDGE_MARGIN = 8;

const TAB_BAR_HEIGHT = 70;
const BUTTON_BOTTOM_OFFSET = TAB_BAR_HEIGHT + 16;

const IDLE_OPACITY = 0.35;
const ACTIVE_OPACITY = 1;

const CHATBOT_LOGO = require("../assets/routex-ai-logo.png");

const PASSENGER_TYPES = [
  "Regular",
  "Student",
  "Senior Citizen",
  "PWD",
];

const DISCOUNT_TYPES = [
  "Student",
  "Senior Citizen",
  "PWD",
];

const SUGGESTIONS = [
  "Find available buses",
  "Check bus fares",
  "How do I book a ticket?",
  "Where is my bus?",
];

// ============================================
// HELPERS
// ============================================

const money = (value) => {
  const amount = Number(value);

  if (!Number.isFinite(amount)) return "₱0.00";

  return `₱${amount.toFixed(2)}`;
};

const passengerLabel = (type) => {
  if (type === "Senior Citizen") return "Senior";
  return type;
};

const getErrorMessage = (error, data) => {
  if (data?.error) return data.error;

  if (error?.message) return error.message;

  return "Something went wrong. Please try again.";
};

const getBookingId = (booking) =>
  booking?.booking_id ?? booking?.id ?? null;

const getBookingReference = (booking) =>
  booking?.booking_reference ??
  booking?.reference ??
  booking?.booking_code ??
  "Unavailable";

const getBookingDestination = (booking) =>
  booking?.destination ??
  booking?.destination_location ??
  booking?.dropoff_location ??
  "Not specified";

const getBookingPassengerCount = (booking) =>
  booking?.passenger_count ??
  booking?.total_passengers ??
  booking?.number_of_passengers ??
  "—";

// ============================================
// MAIN COMPONENT
// ============================================

export default function RouteXAIButton() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const [visible, setVisible] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hello! I'm ReX AI. I can help you find buses, check fares, understand bookings, and answer questions about RouteX. How can I help you today?",
    },
  ]);

  // Booking workflow state.
  const [bookingState, setBookingState] = useState(null);
  const [bookingBusy, setBookingBusy] = useState(false);

  // Booking cancellation workflow state.
  const [cancelState, setCancelState] = useState(null);
  const [cancelBusy, setCancelBusy] = useState(false);

  const scrollViewRef = useRef(null);
  const animationRunningRef = useRef(false);
  const didDragRef = useRef(false);
  const bookingCreateInFlightRef = useRef(false);
  const cancellationInFlightRef = useRef(false);

  // ============================================
  // CHAT DIMENSIONS
  // ============================================

  const chatWidth = Math.min(width - 12, 480);

  const chatHeight = Math.min(
    680,
    height * 0.88
  );

  const chatTop = Math.max(
    insets.top + 12,
    (height - chatHeight) / 2
  );

  const keyboardBottomOffset = keyboardVisible
    ? keyboardHeight + 8
    : 0;

  // ============================================
  // KEYBOARD LISTENERS
  // ============================================

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios"
        ? "keyboardWillShow"
        : "keyboardDidShow";

    const hideEvent =
      Platform.OS === "ios"
        ? "keyboardWillHide"
        : "keyboardDidHide";

    const showSubscription = Keyboard.addListener(
      showEvent,
      (event) => {
        const reportedHeight =
          event?.endCoordinates?.height || 0;

        setKeyboardHeight(reportedHeight);
        setKeyboardVisible(true);
      }
    );

    const hideSubscription = Keyboard.addListener(
      hideEvent,
      () => {
        setKeyboardVisible(false);
        setKeyboardHeight(0);
      }
    );

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  // ============================================
  // FLOATING BUTTON POSITION
  // ============================================

  const animatedPosition = useRef(
    new Animated.ValueXY({ x: 0, y: 0 })
  ).current;

  const buttonOffsetRef = useRef({ x: 0, y: 0 });
  const dragStartRef = useRef({ x: 0, y: 0 });

  const buttonOpacity = useRef(
    new Animated.Value(IDLE_OPACITY)
  ).current;

  const safeBottom = Math.max(insets.bottom, 12);

  const initialX = Math.max(
    EDGE_MARGIN,
    width - BUTTON_SIZE - BUTTON_RIGHT
  );

  const initialY = Math.max(
    EDGE_MARGIN,
    height -
      BUTTON_SIZE -
      safeBottom -
      BUTTON_BOTTOM_OFFSET
  );

  const clampOffset = useCallback(
    (x, y) => {
      const minX = EDGE_MARGIN - initialX;

      const maxX =
        width -
        BUTTON_SIZE -
        EDGE_MARGIN -
        initialX;

      const minY = EDGE_MARGIN - initialY;

      const maxY =
        height -
        BUTTON_SIZE -
        EDGE_MARGIN -
        safeBottom -
        BUTTON_BOTTOM_OFFSET -
        initialY;

      return {
        x: Math.max(minX, Math.min(maxX, x)),
        y: Math.max(minY, Math.min(maxY, y)),
      };
    },
    [width, height, initialX, initialY, safeBottom]
  );

  useEffect(() => {
    const nextPosition = clampOffset(
      buttonOffsetRef.current.x,
      buttonOffsetRef.current.y
    );

    buttonOffsetRef.current = nextPosition;
    animatedPosition.setValue(nextPosition);
  }, [clampOffset, animatedPosition]);

  const animateButtonOpacity = useCallback(
    (toValue, duration = 250) => {
      buttonOpacity.stopAnimation();

      Animated.timing(buttonOpacity, {
        toValue,
        duration,
        easing: Easing.out(Easing.ease),
        useNativeDriver: false,
      }).start();
    },
    [buttonOpacity]
  );

  // ============================================
  // CHAT ANIMATION VALUES
  // ============================================

  const chatScale = useRef(
    new Animated.Value(0.12)
  ).current;

  const chatTranslateX = useRef(
    new Animated.Value(0)
  ).current;

  const chatTranslateY = useRef(
    new Animated.Value(0)
  ).current;

  const chatOpacity = useRef(
    new Animated.Value(0)
  ).current;

  const backdropOpacity = useRef(
    new Animated.Value(0)
  ).current;

  const getButtonCenter = useCallback(() => {
    const offset = buttonOffsetRef.current;

    return {
      x:
        width -
        BUTTON_RIGHT -
        BUTTON_SIZE / 2 +
        offset.x,

      y:
        height -
        safeBottom -
        BUTTON_BOTTOM_OFFSET -
        BUTTON_SIZE / 2 +
        offset.y,
    };
  }, [width, height, safeBottom]);

  // ============================================
  // OPEN CHAT
  // ============================================

  const openChat = useCallback(() => {
    if (animationRunningRef.current || visible) return;

    animationRunningRef.current = true;

    buttonOpacity.stopAnimation();
    buttonOpacity.setValue(ACTIVE_OPACITY);

    const center = getButtonCenter();
    const chatCenterY = chatTop + chatHeight / 2;

    chatTranslateX.setValue(center.x - width / 2);
    chatTranslateY.setValue(center.y - chatCenterY);

    chatScale.setValue(0.12);
    chatOpacity.setValue(0);
    backdropOpacity.setValue(0);

    setKeyboardVisible(false);
    setKeyboardHeight(0);

    setVisible(true);
  }, [
    visible,
    buttonOpacity,
    getButtonCenter,
    width,
    chatTop,
    chatHeight,
    chatTranslateX,
    chatTranslateY,
    chatScale,
    chatOpacity,
    backdropOpacity,
  ]);

  // ============================================
  // OPEN ANIMATION
  // ============================================

  useEffect(() => {
    if (!visible) return;

    const animation = Animated.parallel([
      Animated.spring(chatScale, {
        toValue: 1,
        damping: 19,
        stiffness: 150,
        mass: 0.8,
        useNativeDriver: true,
      }),

      Animated.spring(chatTranslateX, {
        toValue: 0,
        damping: 19,
        stiffness: 150,
        mass: 0.8,
        useNativeDriver: true,
      }),

      Animated.spring(chatTranslateY, {
        toValue: 0,
        damping: 19,
        stiffness: 150,
        mass: 0.8,
        useNativeDriver: true,
      }),

      Animated.timing(chatOpacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),

      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ]);

    animation.start(() => {
      animationRunningRef.current = false;
    });

    return () => animation.stop();
  }, [
    visible,
    chatScale,
    chatTranslateX,
    chatTranslateY,
    chatOpacity,
    backdropOpacity,
  ]);

  // ============================================
  // CLOSE CHAT
  // ============================================

  const closeChat = useCallback(() => {
    if (!visible || animationRunningRef.current) return;

    Keyboard.dismiss();

    setKeyboardVisible(false);
    setKeyboardHeight(0);

    animationRunningRef.current = true;

    const center = getButtonCenter();
    const chatCenterY = chatTop + chatHeight / 2;

    Animated.parallel([
      Animated.spring(chatScale, {
        toValue: 0.12,
        damping: 20,
        stiffness: 170,
        mass: 0.8,
        useNativeDriver: true,
      }),

      Animated.spring(chatTranslateX, {
        toValue: center.x - width / 2,
        damping: 20,
        stiffness: 170,
        mass: 0.8,
        useNativeDriver: true,
      }),

      Animated.spring(chatTranslateY, {
        toValue: center.y - chatCenterY,
        damping: 20,
        stiffness: 170,
        mass: 0.8,
        useNativeDriver: true,
      }),

      Animated.timing(chatOpacity, {
        toValue: 0,
        duration: 130,
        useNativeDriver: true,
      }),

      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      animationRunningRef.current = false;

      if (finished) {
        setVisible(false);
        animateButtonOpacity(IDLE_OPACITY, 300);
      }
    });
  }, [
    visible,
    getButtonCenter,
    width,
    chatTop,
    chatHeight,
    chatScale,
    chatTranslateX,
    chatTranslateY,
    chatOpacity,
    backdropOpacity,
    animateButtonOpacity,
  ]);

  // ============================================
  // DRAG GESTURE
  // ============================================

  const panGesture = usePanGesture({
    minDistance: 3,
    runOnJS: true,

    onBegin: () => {
      dragStartRef.current = {
        x: buttonOffsetRef.current.x,
        y: buttonOffsetRef.current.y,
      };

      didDragRef.current = false;

      animateButtonOpacity(ACTIVE_OPACITY, 150);
    },

    onUpdate: (event) => {
      const movedX = event.translationX;
      const movedY = event.translationY;

      if (
        Math.abs(movedX) > 2 ||
        Math.abs(movedY) > 2
      ) {
        didDragRef.current = true;
      }

      const nextPosition = clampOffset(
        dragStartRef.current.x + movedX,
        dragStartRef.current.y + movedY
      );

      buttonOffsetRef.current = nextPosition;
      animatedPosition.setValue(nextPosition);
    },

    onDeactivate: () => {
      const current = buttonOffsetRef.current;

      const buttonCenterX =
        width -
        BUTTON_RIGHT -
        BUTTON_SIZE / 2 +
        current.x;

      const snapToLeft = buttonCenterX < width / 2;

      const targetX = snapToLeft
        ? EDGE_MARGIN - initialX
        : width -
          BUTTON_SIZE -
          EDGE_MARGIN -
          initialX;

      const targetPosition = clampOffset(
        targetX,
        current.y
      );

      buttonOffsetRef.current = targetPosition;

      Animated.spring(animatedPosition, {
        toValue: targetPosition,
        damping: 18,
        stiffness: 140,
        mass: 0.8,
        useNativeDriver: false,
      }).start();

      didDragRef.current = false;

      animateButtonOpacity(IDLE_OPACITY, 300);
    },
  });

  // ============================================
  // MESSAGE HELPER
  // ============================================

  const addAssistantMessage = useCallback((content) => {
    setMessages((previous) => [
      ...previous,
      {
        id: `${Date.now()}-${Math.random()}`,
        role: "assistant",
        content: String(content ?? ""),
      },
    ]);
  }, []);

  // ============================================
  // EDGE FUNCTION ACTION HELPER
  // ============================================

  const invokeBookingAction = useCallback(
    async (body) => {
      const { data, error } =
        await supabase.functions.invoke(
          "routex-ai-assistant",
          { body }
        );

      if (error || !data?.success) {
        const actionError = new Error(
          getErrorMessage(error, data)
        );
        actionError.code = data?.code ?? null;
        throw actionError;
      }

      return data;
    },
    []
  );

  // ============================================
  // START BOOKING
  // ============================================

  const startBooking = useCallback(async () => {
    if (bookingBusy || cancelBusy || sending) return;

    Keyboard.dismiss();

    setCancelState(null);
    setBookingBusy(true);

    setBookingState({
      stage: "loading",
      buses: [],
    });

    try {
      const data = await invokeBookingAction({
        action: "booking_options",
      });

      if (!data.buses?.length) {
        setBookingState({
          stage: "empty",
          buses: [],
        });

        addAssistantMessage(
          "I couldn't find a bus that is currently docked and available for booking. Please try again later."
        );

        return;
      }

      const destinationOptions = Array.from(
        new Map(
          data.buses.flatMap((bus) => (bus.destinations ?? []).map((item) => [
            String(item.destination).trim().toLowerCase(),
            String(item.destination).trim(),
          ]))
        ).values()
      );

      setBookingState({
        stage: "select_destination",
        buses: data.buses,
        destinationOptions,
        selectedBus: null,
        destination: null,
        boardingTerminal: null,
        passengers: {
          Regular: 0,
          Student: 0,
          "Senior Citizen": 0,
          PWD: 0,
        },
        preview: null,
        result: null,
      });

      addAssistantMessage(
        "Sure! Let's plan your trip. First, where are you going?"
      );
    } catch (error) {
      setBookingState(null);

      addAssistantMessage(
        `I couldn't retrieve the available buses. ${error.message}`
      );
    } finally {
      setBookingBusy(false);
    }
  }, [
    bookingBusy,
    cancelBusy,
    sending,
    invokeBookingAction,
    addAssistantMessage,
  ]);

  // ============================================
  // SELECT BUS
  // ============================================

  const selectBus = useCallback((bus) => {
    setBookingState((previous) => {
      if (!previous) return previous;

      return {
        ...previous,
        stage: "configure",
        selectedBus: bus,
        preview: null,
      };
    });
  }, []);

  // ============================================
  // SELECT DESTINATION
  // ============================================

  const selectDestination = useCallback((destination) => {
    setBookingState((previous) => {
      if (!previous) return previous;

      return {
        ...previous,
        destination,
        boardingTerminal: null,
        selectedBus: null,
        preview: null,
        stage: "select_terminal",
      };
    });
    addAssistantMessage(`You're travelling to ${destination}. Which terminal will you board at?`);
  }, [addAssistantMessage]);

  const selectBoardingTerminal = useCallback((terminal) => {
    setBookingState((previous) => {
      if (!previous) return previous;
      return {
        ...previous,
        boardingTerminal: terminal,
        selectedBus: null,
        preview: null,
        stage: "select_bus",
      };
    });
    addAssistantMessage(`Great. I'll show buses going to ${bookingState?.destination} from ${terminal.terminal_name}.`);
  }, [addAssistantMessage, bookingState?.destination]);

  // ============================================
  // CHANGE PASSENGER QUANTITY
  // ============================================

  const changePassengerCount = useCallback(
    (type, change) => {
      setBookingState((previous) => {
        if (!previous) return previous;

        const current = Number(
          previous.passengers?.[type] ?? 0
        );

        const total = Object.values(
          previous.passengers ?? {}
        ).reduce(
          (sum, value) => sum + Number(value || 0),
          0
        );

        const next = Math.max(
          0,
          Math.min(20, current + change)
        );

        if (change > 0 && total >= 20) {
          return previous;
        }

        const passengers = {
          ...previous.passengers,
          [type]: next,
        };

        return {
          ...previous,
          passengers,
          preview: null,
          stage: "configure",
        };
      });
    },
    []
  );

  // ============================================
  // BUILD PASSENGER ARRAY
  // ============================================

  const getPassengerArray = useCallback((passengers) => {
    const result = [];

    PASSENGER_TYPES.forEach((type) => {
      const quantity = Number(passengers?.[type] ?? 0);

      for (let index = 0; index < quantity; index += 1) {
        result.push({
          passenger_type: type,
        });
      }
    });

    return result;
  }, []);

  // ============================================
  // CHECK AVAILABILITY
  // ============================================

  const checkBookingAvailability = useCallback(async () => {
    if (
      bookingBusy ||
      cancelBusy ||
      !bookingState?.selectedBus
    ) {
      return;
    }

    if (!bookingState.destination) {
      addAssistantMessage(
        "Please select your destination first."
      );
      return;
    }

    const passengers = getPassengerArray(
      bookingState.passengers
    );

    if (!passengers.length) {
      addAssistantMessage(
        "Please select at least one passenger."
      );
      return;
    }

    Keyboard.dismiss();
    setBookingBusy(true);

    setBookingState((previous) => ({
      ...previous,
      stage: "checking",
      preview: null,
    }));

    try {
      const data = await invokeBookingAction({
        action: "booking_availability",
        docking_id: bookingState.selectedBus.docking_id,
        destination: bookingState.destination,
        boarding_terminal_id: bookingState.boardingTerminal?.terminal_id,
        passengers,
      });

      if (
        data.action !== "booking_availability" ||
        !data.bus ||
        !data.availability ||
        !Number.isFinite(Number(data.availability.available_seats)) ||
        !Array.isArray(data.breakdown) ||
        !Number.isFinite(Number(data.total_amount)) ||
        typeof data.can_book !== "boolean"
      ) {
        throw new Error("The seat availability response was incomplete. Please try again.");
      }

      setBookingState((previous) => ({
        ...previous,
        stage: "preview",
        preview: data,
      }));

      addAssistantMessage(
        "I've checked the latest seat availability. Please review the booking summary below. Your reservation will not be created until you confirm."
      );
    } catch (error) {
      setBookingState((previous) => ({
        ...previous,
        stage: "configure",
        preview: null,
      }));

      addAssistantMessage(error.message);
    } finally {
      setBookingBusy(false);
    }
  }, [
    bookingBusy,
    cancelBusy,
    bookingState,
    getPassengerArray,
    invokeBookingAction,
    addAssistantMessage,
  ]);

  // ============================================
  // CONFIRM BOOKING
  // ============================================

  const confirmBooking = useCallback(async () => {
    if (
      bookingCreateInFlightRef.current ||
      bookingBusy ||
      cancelBusy ||
      bookingState?.stage !== "preview" ||
      !bookingState?.preview?.can_book
    ) {
      return;
    }

    // Set synchronously before React renders the disabled state.
    bookingCreateInFlightRef.current = true;
    Keyboard.dismiss();
    setBookingBusy(true);

    setBookingState((previous) => ({
      ...previous,
      stage: "creating",
    }));

    try {
      const passengers = getPassengerArray(
        bookingState.passengers
      );

      if (passengers.length === 0) {
        setBookingState((previous) => ({
          ...previous,
          stage: "configure",
          preview: null,
        }));
        addAssistantMessage("Please add at least one passenger before confirming your booking.");
        return;
      }

      const data = await invokeBookingAction({
        action: "create_booking",
        confirmed: true,
        docking_id: bookingState.selectedBus.docking_id,
        destination: bookingState.destination,
        boarding_terminal_id: bookingState.boardingTerminal?.terminal_id,
        passengers,
      });

      const booking = data.booking ?? {};

      if (!booking.booking_id || !booking.booking_reference) {
        throw new Error("The server response did not include a confirmed booking reference.");
      }

      setBookingState((previous) => ({
        ...previous,
        stage: "success",
        result: booking,
      }));

      addAssistantMessage(
        `Your booking has been created successfully. Your booking reference is ${booking.booking_reference}. Please complete payment before the reservation expires.`
      );
    } catch (error) {
      // A transport failure can happen after the server committed the
      // reservation but before the app received its response. Do not
      // return to the confirm screen and invite a duplicate reservation.
      const confirmedServerRejection = Boolean(error?.code);

      setBookingState((previous) => ({
        ...previous,
        stage: confirmedServerRejection ? "configure" : "uncertain",
        preview: null,
        error: error.message,
      }));

      addAssistantMessage(
        confirmedServerRejection
          ? `${error.message} Please review your selections and check availability again.`
          : "I couldn't confirm whether the reservation was completed because the connection was interrupted. Please check My Bookings before trying again so you don't create a duplicate reservation."
      );
    } finally {
      bookingCreateInFlightRef.current = false;
      setBookingBusy(false);
    }
  }, [
    bookingBusy,
    cancelBusy,
    bookingState,
    getPassengerArray,
    invokeBookingAction,
    addAssistantMessage,
  ]);

  // ============================================
  // CLOSE / RESET BOOKING PANEL
  // ============================================

  const cancelBooking = useCallback(() => {
    if (bookingBusy) return;

    setBookingState(null);

    addAssistantMessage(
      "The booking process has been closed. No reservation was created."
    );
  }, [bookingBusy, addAssistantMessage]);

  // ============================================
  // LOAD CANCELLATION OPTIONS
  // ============================================

  const loadCancellationOptions = useCallback(async () => {
    if (cancelBusy || bookingBusy) return;

    Keyboard.dismiss();

    setBookingState(null);
    setCancelBusy(true);

    setCancelState({
      stage: "loading",
      bookings: [],
      selectedBooking: null,
      result: null,
    });

    try {
      const data = await invokeBookingAction({
        action: "cancel_options",
      });

      const bookings = Array.isArray(data.bookings)
        ? data.bookings
        : Array.isArray(data.cancel_options)
          ? data.cancel_options
          : [];

      if (bookings.length === 0) {
        setCancelState({
          stage: "empty",
          bookings: [],
          selectedBooking: null,
          result: null,
        });

        addAssistantMessage(
          "I couldn't find any bookings currently eligible for cancellation. Only bookings that meet the cancellation rules configured by RouteX can be cancelled here."
        );

        return;
      }

      setCancelState({
        stage: "select",
        bookings,
        selectedBooking: null,
        result: null,
      });

      addAssistantMessage(
        "I found your available booking records. Select the booking you want to cancel. Please review the reference and trip details carefully."
      );
    } catch (error) {
      setCancelState({
        stage: "error",
        bookings: [],
        selectedBooking: null,
        result: null,
        error: error.message,
      });

      addAssistantMessage(
        `I couldn't retrieve your bookings for cancellation. ${error.message}`
      );
    } finally {
      setCancelBusy(false);
    }
  }, [
    cancelBusy,
    bookingBusy,
    invokeBookingAction,
    addAssistantMessage,
  ]);

  // ============================================
  // SELECT BOOKING TO CANCEL
  // ============================================

  const selectCancellationBooking = useCallback((booking) => {
    if (cancelBusy) return;

    setCancelState((previous) => {
      if (!previous) return previous;

      return {
        ...previous,
        stage: "confirm",
        selectedBooking: booking,
        result: null,
      };
    });
  }, [cancelBusy]);

  // ============================================
  // BACK TO CANCELLATION OPTIONS
  // ============================================

  const backToCancellationOptions = useCallback(() => {
    if (cancelBusy) return;

    setCancelState((previous) => {
      if (!previous) return previous;

      return {
        ...previous,
        stage: "select",
        selectedBooking: null,
        result: null,
      };
    });
  }, [cancelBusy]);

  // ============================================
  // CONFIRM BOOKING CANCELLATION
  // ============================================

  const confirmCancellation = useCallback(async () => {
    if (
      cancellationInFlightRef.current ||
      cancelBusy ||
      cancelState?.stage !== "confirm" ||
      !cancelState?.selectedBooking
    ) {
      return;
    }

    const booking = cancelState.selectedBooking;
    const bookingId = getBookingId(booking);

    if (!bookingId) {
      addAssistantMessage(
        "I couldn't identify the selected booking. Please reload your bookings and try again."
      );

      setCancelState((previous) => ({
        ...previous,
        stage: "error",
        error: "The selected booking does not contain a booking ID.",
      }));

      return;
    }

    cancellationInFlightRef.current = true;
    Keyboard.dismiss();
    setCancelBusy(true);

    setCancelState((previous) => ({
      ...previous,
      stage: "cancelling",
    }));

    try {
      const data = await invokeBookingAction({
        action: "cancel_booking",
        booking_id: bookingId,
        confirmed: true,
      });

      const cancelledBooking =
        data.booking ??
        data.result ??
        booking;

      setCancelState((previous) => ({
        ...previous,
        stage: "success",
        result: cancelledBooking,
      }));

      addAssistantMessage(
        `Your cancellation request was processed successfully. Booking reference: ${getBookingReference(
          cancelledBooking
        )}.`
      );
    } catch (error) {
      setCancelState((previous) => ({
        ...previous,
        stage: "error",
        error: error.message,
      }));

      addAssistantMessage(
        `I couldn't cancel this booking. ${error.message}`
      );
    } finally {
      cancellationInFlightRef.current = false;
      setCancelBusy(false);
    }
  }, [
    cancelBusy,
    cancelState,
    invokeBookingAction,
    addAssistantMessage,
  ]);

  // ============================================
  // CLOSE CANCELLATION PANEL
  // ============================================

  const closeCancellationPanel = useCallback(() => {
    if (cancelBusy) return;

    setCancelState(null);
  }, [cancelBusy]);

  // ============================================
  // SEND MESSAGE
  // ============================================

  const sendMessage = useCallback(
    async (messageOverride) => {
      const message = String(
        messageOverride ?? input
      ).trim();

      if (
        !message ||
        sending ||
        bookingBusy ||
        cancelBusy
      ) {
        return;
      }

      const userMessage = {
        id: `${Date.now()}-user`,
        role: "user",
        content: message,
      };

      const nextMessages = [...messages, userMessage];

      setMessages(nextMessages);
      setInput("");
      setSending(true);

      try {
        // Detect cancellation requests before normal AI chat.
        const cancellationRequest =
          /\b(cancel|cancellation|cancelled|canceled)\b/i.test(
            message
          );

        if (cancellationRequest) {
          await loadCancellationOptions();
          return;
        }

        // Only explicit booking requests start the
        // interactive reservation workflow.
        const explicitBookingRequest =
          /\b(book me|book a bus|book bus|reserve|make a reservation|make a booking|i want to book|i'd like to book|i would like to book|need to book|start booking)\b/i
            .test(message);

        if (explicitBookingRequest) {
          setCancelState(null);

          const data = await invokeBookingAction({
            action: "booking_options",
          });

          if (!data.buses?.length) {
            setBookingState({
              stage: "empty",
              buses: [],
            });

            addAssistantMessage(
              "I couldn't find a bus that is currently docked and available for booking."
            );
          } else {
            const destinationOptions = Array.from(
              new Map(
                data.buses.flatMap((bus) => (bus.destinations ?? []).map((item) => [
                  String(item.destination).trim().toLowerCase(),
                  String(item.destination).trim(),
                ]))
              ).values()
            );

            setBookingState({
              stage: "select_destination",
              buses: data.buses,
              destinationOptions,
              selectedBus: null,
              destination: null,
              boardingTerminal: null,
              passengers: {
                Regular: 0,
                Student: 0,
                "Senior Citizen": 0,
                PWD: 0,
              },
              preview: null,
              result: null,
            });

            addAssistantMessage(
              "Let's find a bus for your trip. First, where are you going?"
            );
          }

          return;
        }

        const { data, error } =
          await supabase.functions.invoke(
            "routex-ai-assistant",
            {
              body: {
                message,
                history: nextMessages
                  .filter((item) => item.id !== "welcome")
                  .slice(-10)
                  .map(({ role, content }) => ({
                    role,
                    content,
                  })),
              },
            }
          );

        if (error) throw error;

        const reply =
          data?.reply ||
          data?.response ||
          data?.message ||
          data?.answer ||
          data?.content ||
          "I couldn't generate a response. Please try again.";

        addAssistantMessage(
          typeof reply === "string"
            ? reply
            : JSON.stringify(reply)
        );
      } catch (error) {
        console.log(
          "REX AI ERROR:",
          error?.message || error
        );

        addAssistantMessage(
          "Sorry, I couldn't connect to ReX AI right now. Please check your internet connection and try again."
        );
      } finally {
        setSending(false);
      }
    },
    [
      input,
      messages,
      sending,
      bookingBusy,
      cancelBusy,
      invokeBookingAction,
      loadCancellationOptions,
      addAssistantMessage,
    ]
  );

  // ============================================
  // AUTO SCROLL
  // ============================================

  useEffect(() => {
    if (!visible) return;

    const timeout = setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({
        animated: true,
      });
    }, 150);

    return () => clearTimeout(timeout);
  }, [
    messages,
    visible,
    sending,
    bookingState,
    bookingBusy,
    cancelState,
    cancelBusy,
    keyboardVisible,
    keyboardHeight,
  ]);

  // ============================================
  // MESSAGE RENDERER
  // ============================================

  const renderMessage = useCallback((item) => {
    const isUser = item.role === "user";

    return (
      <View
        key={item.id}
        style={[
          styles.messageRow,
          isUser
            ? styles.userMessageRow
            : styles.assistantMessageRow,
        ]}
      >
        {!isUser && (
          <View style={styles.assistantAvatar}>
            <Image
              source={CHATBOT_LOGO}
              style={styles.assistantAvatarLogo}
              resizeMode="contain"
            />
          </View>
        )}

        <View
          style={[
            styles.messageBubble,
            isUser
              ? styles.userBubble
              : styles.assistantBubble,
          ]}
        >
          <Text
            style={[
              styles.messageText,
              isUser
                ? styles.userMessageText
                : styles.assistantMessageText,
            ]}
          >
            {item.content}
          </Text>
        </View>
      </View>
    );
  }, []);

  // ============================================
  // BOOKING PANEL
  // ============================================

  const renderBookingPanel = () => {
    if (!bookingState) return null;

    const stage = bookingState.stage;

    const selectedBus = bookingState.selectedBus;
    const destinations = selectedBus?.destinations ?? [];
    const matchingBuses = (bookingState.buses ?? []).filter((bus) => {
      const terminalMatches = Number(bus.terminal_id) === Number(bookingState.boardingTerminal?.terminal_id);
      const destinationMatches = (bus.destinations ?? []).some((item) =>
        String(item.destination).trim().toLowerCase() === String(bookingState.destination ?? "").trim().toLowerCase()
      );
      return terminalMatches && destinationMatches;
    });
    const matchingTerminals = Array.from(
      new Map(
        (bookingState.buses ?? [])
          .filter((bus) => (bus.destinations ?? []).some((item) =>
            String(item.destination).trim().toLowerCase() === String(bookingState.destination ?? "").trim().toLowerCase()
          ))
          .map((bus) => [String(bus.terminal_id), {
            terminal_id: bus.terminal_id,
            terminal_name: bus.terminal_name,
          }])
      ).values()
    );

    const totalPassengers = Object.values(
      bookingState.passengers ?? {}
    ).reduce(
      (sum, value) => sum + Number(value || 0),
      0
    );

    const preview = bookingState.preview;
    const result = bookingState.result;

    return (
      <View style={styles.bookingPanel}>
        <View style={styles.bookingPanelHeader}>
          <View style={styles.bookingPanelIcon}>
            <Ionicons
              name="bus"
              size={20}
              color={COLORS.white}
            />
          </View>

          <View style={styles.bookingPanelHeaderText}>
            <Text style={styles.bookingPanelTitle}>
              {stage === "success"
                ? "Booking created"
                : "Book a bus"}
            </Text>

            <Text style={styles.bookingPanelSubtitle}>
              {stage === "success"
                ? "Your reservation details"
                : "RouteX reservation assistant"}
            </Text>
          </View>

          {!["creating"].includes(stage) && (
            <TouchableOpacity
              onPress={cancelBooking}
              disabled={bookingBusy}
              style={styles.bookingCloseButton}
            >
              <Ionicons
                name="close"
                size={19}
                color={COLORS.text}
              />
            </TouchableOpacity>
          )}
        </View>

        {stage === "loading" && (
          <View style={styles.bookingLoading}>
            <ActivityIndicator
              color={COLORS.primary}
              size="large"
            />

            <Text style={styles.bookingMutedText}>
              Loading destinations and boarding terminals...
            </Text>
          </View>
        )}

        {stage === "empty" && (
          <View style={styles.bookingEmpty}>
            <Ionicons
              name="bus-outline"
              size={30}
              color={COLORS.muted}
            />

            <Text style={styles.bookingEmptyText}>
              No eligible docked buses are available right now.
            </Text>

            <TouchableOpacity
              style={styles.bookingSecondaryButton}
              onPress={startBooking}
              disabled={bookingBusy}
            >
              <Text style={styles.bookingSecondaryButtonText}>
                Try again
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {stage === "select_destination" && (
          <View style={styles.bookingSection}>
            <Text style={styles.bookingSectionTitle}>Where are you going?</Text>
            <Text style={styles.bookingMutedText}>Choose your destination first. I'll use it to find terminals and buses serving that route.</Text>
            <View style={styles.destinationList}>
              {(bookingState.destinationOptions ?? []).map((destination) => (
                <TouchableOpacity
                  key={destination}
                  onPress={() => selectDestination(destination)}
                  style={styles.destinationOption}
                >
                  <View style={styles.destinationOptionLeft}>
                    <Ionicons name="location-outline" size={18} color={COLORS.primary} />
                    <Text style={styles.destinationName}>{destination}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.primary} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {stage === "select_terminal" && (
          <View style={styles.bookingSection}>
            <Text style={styles.bookingSectionTitle}>Where will you board?</Text>
            <Text style={styles.bookingMutedText}>Showing only terminals with buses serving {bookingState.destination}.</Text>
            <View style={styles.destinationList}>
              {matchingTerminals.map((terminal) => (
                <TouchableOpacity
                  key={String(terminal.terminal_id)}
                  onPress={() => selectBoardingTerminal(terminal)}
                  style={styles.destinationOption}
                >
                  <View style={styles.destinationOptionLeft}>
                    <Ionicons name="business-outline" size={18} color={COLORS.primary} />
                    <Text style={styles.destinationName}>{terminal.terminal_name}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.primary} />
                </TouchableOpacity>
              ))}
              {matchingTerminals.length === 0 && (
                <Text style={styles.bookingMutedText}>No boarding terminals currently have an available bus for this destination.</Text>
              )}
            </View>
            <TouchableOpacity style={styles.bookingSecondaryButton} onPress={() => setBookingState((previous) => ({ ...previous, stage: "select_destination", destination: null, boardingTerminal: null }))}>
              <Text style={styles.bookingSecondaryButtonText}>Change destination</Text>
            </TouchableOpacity>
          </View>
        )}

        {stage === "select_bus" && (
          <View style={styles.bookingSection}>
            <Text style={styles.bookingSectionTitle}>Available buses</Text>
            <Text style={styles.bookingMutedText}>{bookingState.destination} · Boarding at {bookingState.boardingTerminal?.terminal_name}</Text>
            {matchingBuses.map((bus) => (
              <TouchableOpacity
                key={String(bus.docking_id)}
                activeOpacity={0.8}
                onPress={() => selectBus(bus)}
                style={styles.busOption}
              >
                <View style={styles.busOptionIcon}><Ionicons name="bus" size={20} color={COLORS.primary} /></View>
                <View style={styles.busOptionInfo}>
                  <Text style={styles.busOptionName}>{bus.bus_name}</Text>
                  <Text style={styles.busOptionMeta}>{bus.company} · {bus.bus_type}</Text>
                  <Text style={styles.busOptionTerminal}>{bus.terminal_name} · {money((bus.destinations ?? []).find((item) => String(item.destination).trim().toLowerCase() === String(bookingState.destination).trim().toLowerCase())?.fare ?? 0)}</Text>
                </View>
                <Ionicons name="chevron-forward" size={19} color={COLORS.primary} />
              </TouchableOpacity>
            ))}
            {matchingBuses.length === 0 && <Text style={styles.bookingMutedText}>No currently docked and available buses match both your destination and boarding terminal.</Text>}
            <TouchableOpacity style={styles.bookingSecondaryButton} onPress={() => setBookingState((previous) => ({ ...previous, stage: "select_terminal", selectedBus: null }))}>
              <Text style={styles.bookingSecondaryButtonText}>Change boarding terminal</Text>
            </TouchableOpacity>
          </View>
        )}

        {stage === "configure" && selectedBus && (
          <View style={styles.bookingSection}>
            <View style={styles.selectedBusCard}>
              <View style={styles.selectedBusIcon}>
                <Ionicons
                  name="bus"
                  size={20}
                  color={COLORS.primary}
                />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.selectedBusName}>
                  {selectedBus.bus_name}
                </Text>

                <Text style={styles.selectedBusMeta}>
                  {selectedBus.company} · {selectedBus.terminal_name}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() =>
                  setBookingState((previous) => ({
                    ...previous,
                    stage: "select_bus",
                    selectedBus: null,
                    preview: null,
                  }))
                }
              >
                <Text style={styles.changeText}>
                  Change
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.selectedBusCard}>
              <View style={styles.selectedBusIcon}><Ionicons name="navigate" size={18} color={COLORS.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.selectedBusName}>{bookingState.boardingTerminal?.terminal_name} to {bookingState.destination}</Text>
                <Text style={styles.selectedBusMeta}>Your selected boarding terminal and destination</Text>
              </View>
            </View>

            <Text style={styles.bookingSectionTitle}>
              Passenger quantities
            </Text>

            {PASSENGER_TYPES.map((type) => {
              const count = Number(
                bookingState.passengers?.[type] ?? 0
              );

              return (
                <View
                  key={type}
                  style={styles.passengerCounter}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.passengerType}>
                      {type}
                    </Text>

                    {DISCOUNT_TYPES.includes(type) && (
                      <Text style={styles.discountHint}>
                        20% discount
                      </Text>
                    )}
                  </View>

                  <TouchableOpacity
                    disabled={count <= 0 || bookingBusy}
                    onPress={() =>
                      changePassengerCount(type, -1)
                    }
                    style={[
                      styles.counterButton,
                      count <= 0 && styles.counterButtonDisabled,
                    ]}
                  >
                    <Ionicons
                      name="remove"
                      size={17}
                      color={COLORS.primary}
                    />
                  </TouchableOpacity>

                  <Text style={styles.passengerCount}>
                    {count}
                  </Text>

                  <TouchableOpacity
                    disabled={
                      totalPassengers >= 20 || bookingBusy
                    }
                    onPress={() =>
                      changePassengerCount(type, 1)
                    }
                    style={styles.counterButton}
                  >
                    <Ionicons
                      name="add"
                      size={17}
                      color={COLORS.primary}
                    />
                  </TouchableOpacity>
                </View>
              );
            })}

            <Text style={styles.bookingFootnote}>
              Maximum of 20 passengers per booking.
            </Text>

            <TouchableOpacity
              activeOpacity={0.85}
              disabled={
                !bookingState.destination ||
                !bookingState.boardingTerminal?.terminal_id ||
                totalPassengers === 0 ||
                bookingBusy
              }
              onPress={checkBookingAvailability}
              style={[
                styles.bookingPrimaryButton,
                (
                  !bookingState.destination ||
                  !bookingState.boardingTerminal?.terminal_id ||
                  totalPassengers === 0 ||
                  bookingBusy
                ) && styles.actionButtonDisabled,
              ]}
            >
              {bookingBusy ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <>
                  <Text style={styles.bookingPrimaryButtonText}>
                    Check availability and fare
                  </Text>

                  <Ionicons
                    name="arrow-forward"
                    size={17}
                    color={COLORS.white}
                  />
                </>
              )}
            </TouchableOpacity>
          </View>
        )}

        {stage === "checking" && (
          <View style={styles.bookingLoading}>
            <ActivityIndicator
              color={COLORS.primary}
              size="large"
            />

            <Text style={styles.bookingMutedText}>
              Checking live seats and fare...
            </Text>
          </View>
        )}

        {stage === "preview" && preview && (
          <View style={styles.bookingSection}>
            <View style={styles.bookingStatusRow}>
              <Ionicons
                name="checkmark-circle"
                size={19}
                color={COLORS.green}
              />

              <Text style={styles.bookingStatusText}>
                Availability checked
              </Text>
            </View>

            <Text style={styles.bookingSectionTitle}>
              Review your booking
            </Text>

            <View style={styles.summaryCard}>
              <SummaryRow
                label="Bus"
                value={preview.bus?.bus_name}
              />

              <SummaryRow
                label="Company"
                value={preview.bus?.company}
              />

              <SummaryRow
                label="Origin"
                value={preview.bus?.terminal_name}
              />

              <SummaryRow
                label="Destination"
                value={preview.destination}
              />

              <SummaryRow
                label="Available seats"
                value={String(
                  preview.availability?.available_seats ?? "—"
                )}
              />

              <SummaryRow
                label="Passengers"
                value={String(preview.passenger_count)}
              />

              <View style={styles.summaryDivider} />

              {preview.breakdown?.map((item, index) => (
                <SummaryRow
                  key={`${item.passenger_type}-${index}`}
                  label={`${item.passenger_type}${
                    item.discount_rate > 0
                      ? " (20% off)"
                      : ""
                  }`}
                  value={money(item.final_fare)}
                />
              ))}

              <View style={styles.summaryDivider} />

              <SummaryRow
                label="Total amount"
                value={money(preview.total_amount)}
                strong
              />
            </View>

            <Text style={styles.bookingFootnote}>
              This is a booking preview. No reservation has been created yet.
              Seat availability will be checked again when you confirm.
            </Text>

            <TouchableOpacity
              activeOpacity={0.85}
              disabled={!preview.can_book || bookingBusy}
              onPress={confirmBooking}
              style={[
                styles.bookingPrimaryButton,
                (!preview.can_book || bookingBusy) &&
                  styles.actionButtonDisabled,
              ]}
            >
              {bookingBusy ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <>
                  <Text style={styles.bookingPrimaryButtonText}>
                    Confirm booking
                  </Text>

                  <Ionicons
                    name="checkmark-circle-outline"
                    size={18}
                    color={COLORS.white}
                  />
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() =>
                setBookingState((previous) => ({
                  ...previous,
                  stage: "configure",
                  preview: null,
                }))
              }
              disabled={bookingBusy}
              style={styles.bookingSecondaryButton}
            >
              <Text style={styles.bookingSecondaryButtonText}>
                Edit booking
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {stage === "creating" && (
          <View style={styles.bookingLoading}>
            <ActivityIndicator
              color={COLORS.primary}
              size="large"
            />

            <Text style={styles.bookingMutedText}>
              Creating your reservation...
            </Text>
          </View>
        )}

        {stage === "uncertain" && (
          <View style={styles.bookingSection}>
            <View style={styles.cancelWarning}>
              <Ionicons
                name="alert-circle-outline"
                size={23}
                color={COLORS.red}
              />
              <Text style={styles.cancelWarningText}>
                The app did not receive a final confirmation. The reservation may already have been recorded. Check My Bookings before attempting another reservation.
              </Text>
            </View>
            <Text style={styles.bookingEmptyText}>
              {bookingState.error || "Reservation status could not be confirmed."}
            </Text>
            <TouchableOpacity
              onPress={() => setBookingState(null)}
              style={styles.bookingPrimaryButton}
            >
              <Text style={styles.bookingPrimaryButtonText}>Close</Text>
            </TouchableOpacity>
          </View>
        )}

        {stage === "success" && result && (
          <View style={styles.bookingSection}>
            <View style={styles.successIcon}>
              <Ionicons
                name="checkmark"
                size={30}
                color={COLORS.white}
              />
            </View>

            <Text style={styles.successTitle}>
              Booking created!
            </Text>

            <Text style={styles.successSubtitle}>
              Your reservation was successfully recorded.
            </Text>

            <View style={styles.referenceCard}>
              <Text style={styles.referenceLabel}>
                BOOKING REFERENCE
              </Text>

              <Text style={styles.referenceValue}>
                {result.booking_reference}
              </Text>
            </View>

            <View style={styles.summaryCard}>
              <SummaryRow
                label="Passengers"
                value={String(result.passenger_count ?? "—")}
              />

              <SummaryRow
                label="Destination"
                value={result.destination_location ?? bookingState.destination}
              />

              <SummaryRow
                label="Total"
                value={money(result.total_amount)}
                strong
              />

              <SummaryRow
                label="Payment status"
                value={result.payment_status ?? "unpaid"}
              />

              <SummaryRow
                label="Booking status"
                value={result.booking_status ?? "pending"}
              />

              {result.expires_at && (
                <SummaryRow
                  label="Expires"
                  value={new Date(
                    result.expires_at
                  ).toLocaleString()}
                />
              )}
            </View>

            <Text style={styles.bookingFootnote}>
              Please complete payment before the reservation expires.
              Your ticket is not yet confirmed until payment is completed.
            </Text>

            <TouchableOpacity
              activeOpacity={0.85}
              disabled={!result.booking_id}
              onPress={() => {
                if (!result.booking_id) {
                  addAssistantMessage(
                    "I couldn't open the payment QR because the booking ID is missing. Please open My Bookings and select this reservation."
                  );
                  return;
                }

                closeChat();

                navigation.navigate("MainTabs", {
                  screen: "Booking",
                  params: {
                    screen: "Payment",
                    params: {
                      bookingId: result.booking_id,
                    },
                  },
                });
              }}
              style={[
                styles.bookingPrimaryButton,
                !result.booking_id && styles.actionButtonDisabled,
              ]}
            >
              <Ionicons
                name="qr-code-outline"
                size={18}
                color={COLORS.white}
              />
              <Text style={styles.bookingPrimaryButtonText}>
                View Payment QR
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setBookingState(null)}
              style={styles.bookingSecondaryButton}
            >
              <Text style={styles.bookingSecondaryButtonText}>
                Done
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  // ============================================
  // CANCELLATION PANEL
  // ============================================

  const renderCancellationPanel = () => {
    if (!cancelState) return null;

    const stage = cancelState.stage;
    const selectedBooking = cancelState.selectedBooking;
    const result = cancelState.result;

    const displayBooking = result ?? selectedBooking;

    return (
      <View style={styles.bookingPanel}>
        <View style={styles.bookingPanelHeader}>
          <View
            style={[
              styles.bookingPanelIcon,
              styles.cancelPanelIcon,
            ]}
          >
            <Ionicons
              name="ticket-outline"
              size={20}
              color={COLORS.white}
            />
          </View>

          <View style={styles.bookingPanelHeaderText}>
            <Text style={styles.bookingPanelTitle}>
              {stage === "success"
                ? "Cancellation complete"
                : "Cancel a booking"}
            </Text>

            <Text style={styles.bookingPanelSubtitle}>
              RouteX booking management
            </Text>
          </View>

          {!["cancelling"].includes(stage) && (
            <TouchableOpacity
              onPress={closeCancellationPanel}
              disabled={cancelBusy}
              style={styles.bookingCloseButton}
            >
              <Ionicons
                name="close"
                size={19}
                color={COLORS.text}
              />
            </TouchableOpacity>
          )}
        </View>

        {stage === "loading" && (
          <View style={styles.bookingLoading}>
            <ActivityIndicator
              color={COLORS.primary}
              size="large"
            />

            <Text style={styles.bookingMutedText}>
              Retrieving your bookings...
            </Text>
          </View>
        )}

        {stage === "empty" && (
          <View style={styles.bookingEmpty}>
            <Ionicons
              name="document-text-outline"
              size={32}
              color={COLORS.muted}
            />

            <Text style={styles.bookingEmptyText}>
              No eligible bookings were found for cancellation.
            </Text>

            <Text style={styles.bookingFootnote}>
              Your booking may already be cancelled, completed, or in a status
              that does not allow cancellation.
            </Text>

            <TouchableOpacity
              style={styles.bookingSecondaryButton}
              onPress={loadCancellationOptions}
              disabled={cancelBusy}
            >
              <Text style={styles.bookingSecondaryButtonText}>
                Refresh bookings
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {stage === "select" && (
          <View style={styles.bookingSection}>
            <Text style={styles.bookingSectionTitle}>
              Select a booking
            </Text>

            <Text style={styles.bookingMutedText}>
              Choose the reservation you want to cancel.
            </Text>

            {(cancelState.bookings ?? []).map((booking, index) => {
              const bookingId = getBookingId(booking);

              const reference = getBookingReference(booking);

              const destination =
                getBookingDestination(booking);

              const passengerCount =
                getBookingPassengerCount(booking);

              const status =
                booking.booking_status ??
                booking.status ??
                "Pending";

              const paymentStatus =
                booking.payment_status ??
                "Unpaid";

              return (
                <TouchableOpacity
                  key={String(bookingId ?? reference ?? index)}
                  activeOpacity={0.8}
                  onPress={() =>
                    selectCancellationBooking(booking)
                  }
                  disabled={cancelBusy}
                  style={styles.cancelBookingOption}
                >
                  <View style={styles.cancelBookingIcon}>
                    <Ionicons
                      name="ticket-outline"
                      size={20}
                      color={COLORS.primary}
                    />
                  </View>

                  <View style={styles.cancelBookingInfo}>
                    <Text style={styles.cancelBookingReference}>
                      {reference}
                    </Text>

                    <Text style={styles.cancelBookingMeta}>
                      Destination: {destination}
                    </Text>

                    <Text style={styles.cancelBookingMeta}>
                      Passengers: {passengerCount}
                    </Text>

                    <Text style={styles.cancelBookingStatus}>
                      {String(status)} · {String(paymentStatus)}
                    </Text>
                  </View>

                  <View style={styles.cancelBookingRight}>
                    <Text style={styles.cancelBookingAmount}>
                      {money(booking.total_amount)}
                    </Text>

                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={COLORS.primary}
                    />
                  </View>
                </TouchableOpacity>
              );
            })}

            <Text style={styles.bookingFootnote}>
              Only bookings returned by the server are displayed here.
            </Text>
          </View>
        )}

        {stage === "confirm" && selectedBooking && (
          <View style={styles.bookingSection}>
            <View style={styles.cancelWarning}>
              <Ionicons
                name="warning-outline"
                size={23}
                color={COLORS.red}
              />

              <Text style={styles.cancelWarningText}>
                Please review this booking carefully. Once confirmed,
                cancellation will be submitted to RouteX.
              </Text>
            </View>

            <Text style={styles.bookingSectionTitle}>
              Confirm cancellation
            </Text>

            <View style={styles.summaryCard}>
              <SummaryRow
                label="Booking reference"
                value={getBookingReference(selectedBooking)}
              />

              <SummaryRow
                label="Destination"
                value={getBookingDestination(selectedBooking)}
              />

              <SummaryRow
                label="Passengers"
                value={String(
                  getBookingPassengerCount(selectedBooking)
                )}
              />

              <SummaryRow
                label="Total amount"
                value={money(selectedBooking.total_amount)}
                strong
              />

              <SummaryRow
                label="Booking status"
                value={
                  selectedBooking.booking_status ??
                  selectedBooking.status ??
                  "—"
                }
              />

              <SummaryRow
                label="Payment status"
                value={
                  selectedBooking.payment_status ?? "—"
                }
              />
            </View>

            <TouchableOpacity
              activeOpacity={0.85}
              disabled={cancelBusy}
              onPress={confirmCancellation}
              style={[
                styles.cancelConfirmButton,
                cancelBusy && styles.actionButtonDisabled,
              ]}
            >
              <Ionicons
                name="close-circle-outline"
                size={19}
                color={COLORS.white}
              />

              <Text style={styles.cancelConfirmButtonText}>
                Confirm cancellation
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={backToCancellationOptions}
              disabled={cancelBusy}
              style={styles.bookingSecondaryButton}
            >
              <Text style={styles.bookingSecondaryButtonText}>
                Choose another booking
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {stage === "cancelling" && (
          <View style={styles.bookingLoading}>
            <ActivityIndicator
              color={COLORS.red}
              size="large"
            />

            <Text style={styles.bookingMutedText}>
              Processing your cancellation...
            </Text>

            <Text style={styles.bookingFootnote}>
              Please do not close the app while this request is processing.
            </Text>
          </View>
        )}

        {stage === "success" && displayBooking && (
          <View style={styles.bookingSection}>
            <View
              style={[
                styles.successIcon,
                styles.cancelSuccessIcon,
              ]}
            >
              <Ionicons
                name="checkmark"
                size={30}
                color={COLORS.white}
              />
            </View>

            <Text style={styles.successTitle}>
              Cancellation processed
            </Text>

            <Text style={styles.successSubtitle}>
              The server reported that your cancellation request was
              successfully processed.
            </Text>

            <View style={styles.referenceCard}>
              <Text style={styles.referenceLabel}>
                BOOKING REFERENCE
              </Text>

              <Text style={styles.referenceValue}>
                {getBookingReference(displayBooking)}
              </Text>
            </View>

            <View style={styles.summaryCard}>
              <SummaryRow
                label="Destination"
                value={getBookingDestination(displayBooking)}
              />

              <SummaryRow
                label="Booking status"
                value={
                  displayBooking.booking_status ??
                  displayBooking.status ??
                  "Cancelled"
                }
              />

              <SummaryRow
                label="Payment status"
                value={
                  displayBooking.payment_status ?? "—"
                }
              />

              <SummaryRow
                label="Total amount"
                value={money(displayBooking.total_amount)}
                strong
              />
            </View>

            <Text style={styles.bookingFootnote}>
              If you have already paid, any refund or payment adjustment
              must follow RouteX's applicable payment and refund policy.
            </Text>

            <TouchableOpacity
              onPress={() => setCancelState(null)}
              style={styles.bookingPrimaryButton}
            >
              <Text style={styles.bookingPrimaryButtonText}>
                Done
              </Text>

              <Ionicons
                name="checkmark"
                size={18}
                color={COLORS.white}
              />
            </TouchableOpacity>
          </View>
        )}

        {stage === "error" && (
          <View style={styles.bookingSection}>
            <View style={styles.cancelErrorIcon}>
              <Ionicons
                name="alert-circle-outline"
                size={30}
                color={COLORS.red}
              />
            </View>

            <Text style={styles.successTitle}>
              Cancellation unsuccessful
            </Text>

            <Text style={styles.bookingEmptyText}>
              {cancelState.error ||
                "Something went wrong while processing your cancellation."}
            </Text>

            <TouchableOpacity
              onPress={loadCancellationOptions}
              disabled={cancelBusy}
              style={styles.bookingPrimaryButton}
            >
              <Text style={styles.bookingPrimaryButtonText}>
                Reload my bookings
              </Text>

              <Ionicons
                name="refresh"
                size={17}
                color={COLORS.white}
              />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={closeCancellationPanel}
              disabled={cancelBusy}
              style={styles.bookingSecondaryButton}
            >
              <Text style={styles.bookingSecondaryButtonText}>
                Close
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  // ============================================
  // FLOATING BUTTON STYLE
  // ============================================

  const floatingButtonStyle = useMemo(
    () => [
      styles.floatingButton,
      {
        right: BUTTON_RIGHT,
        bottom: safeBottom + BUTTON_BOTTOM_OFFSET,
        opacity: buttonOpacity,
        transform: [
          { translateX: animatedPosition.x },
          { translateY: animatedPosition.y },
        ],
      },
    ],
    [
      safeBottom,
      animatedPosition,
      buttonOpacity,
    ]
  );

  // ============================================
  // CHAT ANIMATION STYLE
  // ============================================

  const animatedChatStyle = {
    opacity: chatOpacity,
    transform: [
      { translateX: chatTranslateX },
      { translateY: chatTranslateY },
      { scale: chatScale },
    ],
  };

  // ============================================
  // RENDER
  // ============================================

  return (
    <>
      {/* FLOATING CHATBOT BUTTON */}

      <View
        collapsable={false}
        pointerEvents="box-none"
        style={styles.floatingOverlay}
      >
        <GestureDetector gesture={panGesture}>
          <Animated.View style={floatingButtonStyle}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => {
                if (!didDragRef.current) {
                  openChat();
                }
              }}
              style={styles.floatingButtonTouchable}
              accessibilityRole="button"
              accessibilityLabel="Open ReX AI Assistant"
            >
              <Image
                source={CHATBOT_LOGO}
                style={styles.floatingButtonLogo}
                resizeMode="contain"
              />

              <View style={styles.onlineDot} />
            </TouchableOpacity>
          </Animated.View>
        </GestureDetector>
      </View>

      {/* CHAT MODAL */}

      <Modal
        visible={visible}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={closeChat}
      >
        <View style={styles.modalRoot}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.modalBackdrop,
              { opacity: backdropOpacity },
            ]}
          />

          <TouchableOpacity
            activeOpacity={1}
            onPress={closeChat}
            style={styles.backdropTouchArea}
          />

          <Animated.View
            style={[
              styles.chatContainer,
              {
                width: chatWidth,
                top: chatTop,
                height: keyboardVisible
                  ? undefined
                  : chatHeight,
                bottom: keyboardVisible
                  ? keyboardBottomOffset
                  : undefined,
                left: (width - chatWidth) / 2,
              },
              animatedChatStyle,
            ]}
          >
            {/* HEADER */}

            <View style={styles.chatHeader}>
              <View style={styles.headerLeft}>
                <View style={styles.headerAvatar}>
                  <Image
                    source={CHATBOT_LOGO}
                    style={styles.headerAvatarLogo}
                    resizeMode="contain"
                  />
                </View>

                <View>
                  <Text style={styles.headerTitle}>
                    ReX AI
                  </Text>

                  <View style={styles.onlineStatus}>
                    <View style={styles.headerOnlineDot} />

                    <Text style={styles.headerSubtitle}>
                      Your RouteX travel assistant
                    </Text>
                  </View>
                </View>
              </View>

              <TouchableOpacity
                onPress={closeChat}
                activeOpacity={0.7}
                style={styles.closeButton}
              >
                <Ionicons
                  name="close"
                  size={23}
                  color={COLORS.text}
                />
              </TouchableOpacity>
            </View>

            {/* MESSAGES */}

            <ScrollView
              ref={scrollViewRef}
              style={styles.chatMessages}
              contentContainerStyle={
                styles.chatMessagesContent
              }
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={
                Platform.OS === "ios"
                  ? "interactive"
                  : "on-drag"
              }
              showsVerticalScrollIndicator={false}
            >
              {messages.map(renderMessage)}

              {bookingState && renderBookingPanel()}

              {cancelState && renderCancellationPanel()}

              {sending && (
                <View style={styles.typingRow}>
                  <View style={styles.assistantAvatar}>
                    <Image
                      source={CHATBOT_LOGO}
                      style={styles.assistantAvatarLogo}
                      resizeMode="contain"
                    />
                  </View>

                  <View style={styles.typingBubble}>
                    <ActivityIndicator
                      size="small"
                      color={COLORS.primary}
                    />

                    <Text style={styles.typingText}>
                      ReX AI is thinking...
                    </Text>
                  </View>
                </View>
              )}

              {messages.length === 1 &&
                !sending &&
                !bookingState &&
                !cancelState && (
                  <View style={styles.suggestionsContainer}>
                    <Text style={styles.suggestionsTitle}>
                      Try asking me
                    </Text>

                    {SUGGESTIONS.map((suggestion) => (
                      <TouchableOpacity
                        key={suggestion}
                        activeOpacity={0.75}
                        onPress={() => sendMessage(suggestion)}
                        style={styles.suggestionButton}
                      >
                        <Text style={styles.suggestionText}>
                          {suggestion}
                        </Text>

                        <Ionicons
                          name="arrow-forward"
                          size={16}
                          color={COLORS.primary}
                        />
                      </TouchableOpacity>
                    ))}

                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={startBooking}
                      disabled={
                        bookingBusy ||
                        cancelBusy ||
                        sending
                      }
                      style={styles.startBookingButton}
                    >
                      <Ionicons
                        name="ticket-outline"
                        size={17}
                        color={COLORS.white}
                      />

                      <Text style={styles.startBookingButtonText}>
                        Start booking a bus
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
            </ScrollView>

            {/* INPUT AREA */}

            <View style={styles.inputArea}>
              <View style={styles.inputContainer}>
                <TextInput
                  value={input}
                  onChangeText={setInput}
                  placeholder="Ask ReX AI anything..."
                  placeholderTextColor={COLORS.muted}
                  style={styles.textInput}
                  multiline
                  maxLength={2000}
                  editable={
                    !sending &&
                    !bookingBusy &&
                    !cancelBusy
                  }
                  returnKeyType="default"
                  blurOnSubmit={false}
                  keyboardAppearance="light"
                />

                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={
                    !input.trim() ||
                    sending ||
                    bookingBusy ||
                    cancelBusy
                  }
                  onPress={() => sendMessage()}
                  style={[
                    styles.sendButton,
                    (
                      !input.trim() ||
                      sending ||
                      bookingBusy ||
                      cancelBusy
                    ) && styles.sendButtonDisabled,
                  ]}
                >
                  {sending || cancelBusy ? (
                    <ActivityIndicator
                      size="small"
                      color={COLORS.white}
                    />
                  ) : (
                    <Ionicons
                      name="send"
                      size={18}
                      color={COLORS.white}
                    />
                  )}
                </TouchableOpacity>
              </View>

              <Text style={styles.footerText}>
                ReX AI may make mistakes. Verify important travel information.
              </Text>
            </View>
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

// ============================================
// SUMMARY ROW
// ============================================

function SummaryRow({ label, value, strong = false }) {
  return (
    <View style={styles.summaryRow}>
      <Text
        style={[
          styles.summaryLabel,
          strong && styles.summaryStrong,
        ]}
      >
        {label}
      </Text>

      <Text
        style={[
          styles.summaryValue,
          strong && styles.summaryStrong,
        ]}
      >
        {value || "—"}
      </Text>
    </View>
  );
}

// ============================================
// STYLES
// ============================================

const styles = StyleSheet.create({
  floatingOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    elevation: 9999,
  },

  floatingButton: {
    position: "absolute",
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 9999,
    elevation: 15,
    shadowColor: "#174DB5",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
  },

  floatingButtonTouchable: {
    width: "100%",
    height: "100%",
    borderRadius: BUTTON_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },

  floatingButtonLogo: {
    width: 43,
    height: 43,
  },

  onlineDot: {
    position: "absolute",
    right: 4,
    top: 4,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#31D69B",
    borderWidth: 2,
    borderColor: COLORS.white,
  },

  modalRoot: {
    flex: 1,
    backgroundColor: "transparent",
  },

  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(14, 34, 67, 0.42)",
  },

  backdropTouchArea: {
    ...StyleSheet.absoluteFillObject,
  },

  chatContainer: {
    position: "absolute",
    alignSelf: "center",
    backgroundColor: COLORS.background,
    borderRadius: 22,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: "column",
    elevation: 18,
    shadowColor: "#17365F",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 15,
  },

  chatHeader: {
    minHeight: 76,
    flexShrink: 0,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 17,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },

  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },

  headerAvatar: {
    width: 43,
    height: 43,
    borderRadius: 15,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },

  headerAvatarLogo: {
    width: 35,
    height: 35,
  },

  headerTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "800",
  },

  onlineStatus: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },

  headerOnlineDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#31C48D",
    marginRight: 6,
  },

  headerSubtitle: {
    fontSize: 11,
    color: COLORS.muted,
  },

  closeButton: {
    width: 37,
    height: 37,
    borderRadius: 13,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
  },

  chatMessages: {
    flex: 1,
    minHeight: 0,
  },

  chatMessagesContent: {
    padding: 15,
    paddingBottom: 22,
    flexGrow: 1,
  },

  messageRow: {
    width: "100%",
    flexDirection: "row",
    marginBottom: 15,
    alignItems: "flex-end",
  },

  assistantMessageRow: {
    justifyContent: "flex-start",
  },

  userMessageRow: {
    justifyContent: "flex-end",
  },

  assistantAvatar: {
    width: 29,
    height: 29,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
    overflow: "hidden",
  },

  assistantAvatarLogo: {
    width: 24,
    height: 24,
  },

  messageBubble: {
    maxWidth: "82%",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 17,
  },

  assistantBubble: {
    backgroundColor: COLORS.white,
    borderBottomLeftRadius: 5,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  userBubble: {
    backgroundColor: COLORS.primary,
    borderBottomRightRadius: 5,
  },

  messageText: {
    fontSize: 14,
    lineHeight: 21,
  },

  assistantMessageText: {
    color: COLORS.text,
  },

  userMessageText: {
    color: COLORS.white,
  },

  typingRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 15,
  },

  typingBubble: {
    minHeight: 42,
    backgroundColor: COLORS.white,
    borderRadius: 15,
    borderBottomLeftRadius: 5,
    paddingHorizontal: 13,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  typingText: {
    color: COLORS.muted,
    fontSize: 12,
  },

  suggestionsContainer: {
    marginTop: 9,
    marginLeft: 37,
  },

  suggestionsTitle: {
    fontSize: 12,
    color: COLORS.muted,
    fontWeight: "700",
    marginBottom: 9,
  },

  suggestionButton: {
    minHeight: 43,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 13,
    paddingHorizontal: 12,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  suggestionText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "600",
    marginRight: 8,
  },

  startBookingButton: {
    minHeight: 45,
    backgroundColor: COLORS.primary,
    borderRadius: 13,
    paddingHorizontal: 13,
    marginTop: 3,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },

  startBookingButtonText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: "800",
  },

  inputArea: {
    flexShrink: 0,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: 13,
    paddingTop: 12,
    paddingBottom: 10,
  },

  inputContainer: {
    minHeight: 49,
    maxHeight: 120,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 13,
    paddingRight: 6,
  },

  textInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 105,
    color: COLORS.text,
    fontSize: 14,
    paddingTop: 10,
    paddingBottom: 10,
    textAlignVertical: "center",
  },

  sendButton: {
    width: 39,
    height: 39,
    borderRadius: 13,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 7,
  },

  sendButtonDisabled: {
    opacity: 0.45,
  },

  footerText: {
    textAlign: "center",
    color: COLORS.muted,
    fontSize: 9,
    marginTop: 9,
  },

  // ==========================================
  // BOOKING PANEL
  // ==========================================

  bookingPanel: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 13,
    marginBottom: 15,
    marginLeft: 1,
  },

  bookingPanelHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },

  bookingPanelIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },

  bookingPanelHeaderText: {
    flex: 1,
  },

  bookingPanelTitle: {
    fontSize: 15,
    color: COLORS.text,
    fontWeight: "800",
  },

  bookingPanelSubtitle: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 3,
  },

  bookingCloseButton: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
  },

  bookingSection: {
    gap: 10,
  },

  bookingSectionTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "800",
    marginTop: 5,
    marginBottom: 2,
  },

  bookingLoading: {
    minHeight: 110,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },

  bookingMutedText: {
    color: COLORS.muted,
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
  },

  bookingEmpty: {
    alignItems: "center",
    paddingVertical: 15,
    gap: 10,
  },

  bookingEmptyText: {
    color: COLORS.muted,
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
  },

  busOption: {
    minHeight: 69,
    backgroundColor: COLORS.white,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },

  busOptionIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },

  busOptionInfo: {
    flex: 1,
  },

  busOptionName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "800",
  },

  busOptionMeta: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 3,
  },

  busOptionTerminal: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 3,
  },

  selectedBusCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 13,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
  },

  selectedBusIcon: {
    width: 37,
    height: 37,
    borderRadius: 12,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 9,
  },

  selectedBusName: {
    color: COLORS.text,
    fontWeight: "800",
    fontSize: 12,
  },

  selectedBusMeta: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 3,
  },

  changeText: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: "800",
    padding: 5,
  },

  destinationList: {
    gap: 7,
  },

  destinationOption: {
    minHeight: 42,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 11,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  destinationOptionSelected: {
    borderColor: COLORS.primary,
    backgroundColor: "#E8F0FF",
  },

  destinationOptionLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },

  destinationName: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: "600",
  },

  destinationNameSelected: {
    color: COLORS.primary,
    fontWeight: "800",
  },

  destinationFare: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: "800",
  },

  passengerCounter: {
    minHeight: 45,
    backgroundColor: COLORS.white,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  passengerType: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: "700",
  },

  discountHint: {
    color: COLORS.green,
    fontSize: 9,
    marginTop: 2,
  },

  counterButton: {
    width: 29,
    height: 29,
    borderRadius: 9,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
  },

  counterButtonDisabled: {
    opacity: 0.35,
  },

  passengerCount: {
    minWidth: 14,
    textAlign: "center",
    color: COLORS.text,
    fontWeight: "800",
    fontSize: 12,
  },

  bookingFootnote: {
    color: COLORS.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 3,
  },

  bookingPrimaryButton: {
    minHeight: 45,
    backgroundColor: COLORS.primary,
    borderRadius: 13,
    paddingHorizontal: 13,
    marginTop: 5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },

  bookingPrimaryButtonText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: "800",
  },

  actionButtonDisabled: {
    opacity: 0.45,
  },

  bookingSecondaryButton: {
    minHeight: 39,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.background,
    borderRadius: 11,
    paddingHorizontal: 12,
  },

  bookingSecondaryButtonText: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: "800",
  },

  bookingStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#E6F7F0",
    padding: 9,
    borderRadius: 10,
  },

  bookingStatusText: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: "800",
  },

  summaryCard: {
    backgroundColor: COLORS.white,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 10,
  },

  summaryRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },

  summaryLabel: {
    color: COLORS.muted,
    fontSize: 11,
    flex: 1,
  },

  summaryValue: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "right",
    flex: 1,
  },

  summaryStrong: {
    color: COLORS.text,
    fontWeight: "900",
    fontSize: 13,
  },

  summaryDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 2,
  },

  successIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignSelf: "center",
    backgroundColor: COLORS.green,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 5,
  },

  successTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "900",
    textAlign: "center",
  },

  successSubtitle: {
    color: COLORS.muted,
    fontSize: 11,
    textAlign: "center",
  },

  referenceCard: {
    backgroundColor: "#E6F7F0",
    borderRadius: 13,
    padding: 13,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#B9E9D4",
  },

  referenceLabel: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1,
  },

  referenceValue: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: "900",
    marginTop: 5,
    letterSpacing: 1,
  },

  // ==========================================
  // CANCELLATION PANEL
  // ==========================================

  cancelPanelIcon: {
    backgroundColor: COLORS.red,
  },

  cancelBookingOption: {
    minHeight: 76,
    backgroundColor: COLORS.white,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },

  cancelBookingIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },

  cancelBookingInfo: {
    flex: 1,
  },

  cancelBookingReference: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "900",
  },

  cancelBookingMeta: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 3,
  },

  cancelBookingStatus: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: "800",
    marginTop: 4,
  },

  cancelBookingRight: {
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 6,
    marginLeft: 6,
  },

  cancelBookingAmount: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: "800",
  },

  cancelWarning: {
    backgroundColor: "#FCEBEA",
    borderColor: "#F2C7C4",
    borderWidth: 1,
    borderRadius: 11,
    padding: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  cancelWarningText: {
    flex: 1,
    color: COLORS.red,
    fontSize: 11,
    lineHeight: 17,
    fontWeight: "600",
  },

  cancelConfirmButton: {
    minHeight: 45,
    backgroundColor: COLORS.red,
    borderRadius: 13,
    paddingHorizontal: 13,
    marginTop: 5,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },

  cancelConfirmButtonText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: "800",
  },

  cancelSuccessIcon: {
    backgroundColor: COLORS.green,
  },

  cancelErrorIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignSelf: "center",
    backgroundColor: "#FCEBEA",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 5,
  },
});
