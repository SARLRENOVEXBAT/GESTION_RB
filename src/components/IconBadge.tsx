import {
  ArrowLeftRight,
  Banknote,
  BookOpen,
  Briefcase,
  Building2,
  Calculator,
  Car,
  Coffee,
  Coins,
  CreditCard,
  Droplets,
  Dumbbell,
  Factory,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  HardHat,
  Heart,
  HeartPulse,
  Home,
  Image,
  Landmark,
  Laptop,
  Music,
  Newspaper,
  PawPrint,
  PiggyBank,
  Plane,
  Printer,
  Receipt,
  Rocket,
  RotateCcw,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sprout,
  Tag,
  Trees,
  TrendingUp,
  Truck,
  Users,
  Utensils,
  Wallet,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

const ICON_MAP: Record<string, LucideIcon> = {
  utensils: Utensils,
  'shopping-cart': ShoppingCart,
  car: Car,
  home: Home,
  zap: Zap,
  'shopping-bag': ShoppingBag,
  'heart-pulse': HeartPulse,
  heart: Heart,
  'gamepad-2': Gamepad2,
  coffee: Coffee,
  'graduation-cap': GraduationCap,
  plane: Plane,
  users: Users,
  gift: Gift,
  tag: Tag,
  briefcase: Briefcase,
  laptop: Laptop,
  'trending-up': TrendingUp,
  'rotate-ccw': RotateCcw,
  coins: Coins,
  'arrow-left-right': ArrowLeftRight,
  banknote: Banknote,
  landmark: Landmark,
  'piggy-bank': PiggyBank,
  'credit-card': CreditCard,
  wallet: Wallet,
  dumbbell: Dumbbell,
  music: Music,
  smartphone: Smartphone,
  'paw-print': PawPrint,
  shield: Shield,
  'hard-hat': HardHat,
  building: Building2,
  rocket: Rocket,
  droplets: Droplets,
  sprout: Sprout,
  image: Image,
  receipt: Receipt,
  'book-open': BookOpen,
  calculator: Calculator,
  truck: Truck,
  trees: Trees,
  wrench: Wrench,
  factory: Factory,
  printer: Printer,
  newspaper: Newspaper,
  fuel: Fuel,
};

interface IconBadgeProps {
  icon: string;
  color: string;
  size?: 'sm' | 'md' | 'lg';
}

export function IconBadge({ icon, color, size = 'md' }: IconBadgeProps) {
  const Icon = ICON_MAP[icon] ?? Tag;
  const boxClass =
    size === 'sm' ? 'w-8 h-8 rounded-xl' : size === 'lg' ? 'w-12 h-12 rounded-2xl' : 'w-10 h-10 rounded-xl';
  const iconSize = size === 'sm' ? 16 : size === 'lg' ? 22 : 18;

  return (
    <span
      className={`${boxClass} inline-flex items-center justify-center shrink-0`}
      style={{ backgroundColor: `${color}18`, color }}
      aria-hidden="true"
    >
      <Icon size={iconSize} strokeWidth={2} />
    </span>
  );
}

export function RenderIcon({ icon, size = 18, className = '' }: { icon: string; size?: number; className?: string }) {
  const Icon = ICON_MAP[icon] ?? Tag;
  return <Icon size={size} strokeWidth={2} className={className} aria-hidden="true" />;
}
